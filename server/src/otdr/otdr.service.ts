import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CreateConnectionDto } from './dto/create-connection.dto';
import { SendSkippyCommandDto } from './dto/send-skippy-command.dto';
import { Socket } from 'net';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { basename, extname, join } from 'path';
import { randomUUID } from 'crypto';
import {
  CableType,
  CableTypeEnum,
  RunSkippyMetricsWithImageDto,
} from './dto/run-skippy-metrics-with-image.dto';
import { RunSkippyLengthAndIorDto } from './dto/run-skippy-length-and-ior.dto';
import { RunSkippyMetricsWithUploadedImageDto } from './dto/run-skippy-metrics-with-uploaded-image.dto';
import { AiServerDiscoveryService } from '../discovery/ai-server-discovery.service';
import { AI_SERVER_FALLBACK_URL } from '../discovery/ai-discovery.constants';
import { compressImageForAi } from './ai-image.util';

type ConnectionState = 'disconnected' | 'connecting' | 'connected';

interface ConnectionConfig {
  host: string;
  port: number;
  connectTimeoutMs: number;
  commandTimeoutMs: number;
}

/** `${Date.now()}-${randomUUID()}` */
const RUN_ID_PATTERN =
  /^\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class OtdrService implements OnModuleDestroy {
  private readonly logger = new Logger(OtdrService.name);
  private readonly lossAt1310Command =
    'source:wavelength 1310; *wai; initiate; *wai; trace:mdloss?';
  private readonly lossAt1550Command =
    'source:wavelength 1550; *wai; initiate; *wai; trace:mdloss?';
  private readonly lossAt1625Command =
    'source:wavelength 1625; *wai; initiate; *wai; trace:mdloss?';
  private readonly iorAt1310Command =
    'source:wavelength 1310; *wai; sense:fiber:ior?';
  private readonly iorAt1550Command =
    'source:wavelength 1550; *wai; sense:fiber:ior?';
  private readonly iorAt1625Command =
    'source:wavelength 1625; *wai; sense:fiber:ior?';
  private readonly initiateStateCommand = 'INITiate?';
  /**
   * Stops a running measurement on the Yokogawa OTDR, including real-time mode
   * (started on the device or with `initiate:rtime`). `abort` has no reply, so
   * `initiate?` is appended: it gives sendCommand a line to read and reports
   * 0 once the OTDR is idle.
   */
  private readonly stopRealtimeCommand = 'abort; *wai; initiate?';
  private readonly bCursorCommand = 'sense:bcursor?';
  private readonly aCursorCommand = 'sense:acursor?';
  private readonly runStorageDir = join(
    process.env.HFCL_RUNTIME_DATA_DIR ?? process.cwd(),
    process.env.HFCL_RUNTIME_DATA_DIR ? 'otdr-runs' : 'public/otdr-runs',
  );
  private readonly iBrPredictPath = '/api/v1/predict/ibr';
  private readonly flatRibbonPredictPath = '/api/v1/predict/flat_ribbon';
  private readonly multiTubPredictPath = '/api/v1/predict/multi_tube';
  private readonly iBrPredictTimeoutMs = 200000;
  private readonly captureImageUrl =
    process.env.CAPTURE_IMAGE_URL ?? 'http://localhost:5001/capture';
  private readonly captureImageTimeoutMs = 10000;

  private socket: Socket | null = null;
  private state: ConnectionState = 'disconnected';
  private isShuttingDown = false;

  private config: ConnectionConfig = {
    host: '192.168.1.38',
    port: 2288,
    connectTimeoutMs: 5000,
    commandTimeoutMs: 5000,
  };

  private commandChain: Promise<void> = Promise.resolve();

  constructor(private readonly aiServerDiscovery: AiServerDiscoveryService) {}

  async connection(createConnectionDto: CreateConnectionDto) {
    // Allow simulating connection state changes in developer mode without affecting actual OTDR connection
    if (createConnectionDto.developerMode) {
      this.state =
        createConnectionDto.connectionType === 'connect'
          ? 'connected'
          : 'disconnected';
      return {
        message: 'Developer mode: Simulated OTDR connection state change.',
        status: {
          state:
            createConnectionDto.connectionType === 'connect'
              ? 'connected'
              : 'disconnected',
          host: createConnectionDto.host ?? this.config.host,
          port: createConnectionDto.port ?? this.config.port,
          connectTimeoutMs:
            createConnectionDto.connectTimeoutMs ??
            this.config.connectTimeoutMs,
          commandTimeoutMs:
            createConnectionDto.commandTimeoutMs ??
            this.config.commandTimeoutMs,
        },
      };
    }

    if (createConnectionDto.connectionType === 'connect') {
      return this.connect(createConnectionDto);
    }

    return this.disconnect();
  }

  getConnectionStatus() {
    return {
      state: this.state,
      host: this.config.host,
      port: this.config.port,
      connectTimeoutMs: this.config.connectTimeoutMs,
      commandTimeoutMs: this.config.commandTimeoutMs,
    };
  }

  async sendSkippyCommand(sendSkippyCommandDto: SendSkippyCommandDto) {
    const command = sendSkippyCommandDto.command?.trim();

    if (!command) {
      throw new BadRequestException('Command is required.');
    }

    const response = await this.enqueueCommand(() =>
      this.sendCommand(command, sendSkippyCommandDto.timeoutMs),
    );

    return {
      command,
      response,
    };
  }

  async runSkippyLengthAndIor(
    runSkippyLengthAndIorDto: RunSkippyLengthAndIorDto,
  ) {
    const { timeoutMs, developerMode, testAt } = runSkippyLengthAndIorDto;
    const ior: {
      '1310'?: number | null;
      '1550'?: number | null;
      '1625'?: number | null;
    } = {
      '1310': null,
      '1550': null,
      '1625': null,
    };

    if (developerMode) {
      return {
        message: 'Skippy length and IOR executed successfully.',
        readiness: {
          ready: true,
          attempts: 1,
          raw: 'INITiate? response',
        },
        length: 0.1,
        ior: {
          '1310': 0.15,
          '1550': 0.25,
          '1625': 0.35,
        },
      };
    }

    const metricsResult = await this.enqueueCommand(() =>
      this.withRealtimeStopped(timeoutMs, async () => {
        const readyCheck = await this.waitUntilOtdrReady(timeoutMs);
        if (testAt['1310']) {
          const iorResponse1310 = await this.sendCommand(
            this.iorAt1310Command,
            timeoutMs,
          );
          const iorValue1310 = this.extractFirstNumber(iorResponse1310);
          ior['1310'] = iorValue1310;
        }
        if (testAt['1550']) {
          const iorResponse1550 = await this.sendCommand(
            this.iorAt1550Command,
            timeoutMs,
          );
          const iorValue1550 = this.extractFirstNumber(iorResponse1550);
          ior['1550'] = iorValue1550;
        }
        if (testAt['1625']) {
          const iorResponse1625 = await this.sendCommand(
            this.iorAt1625Command,
            timeoutMs,
          );
          const iorValue1625 = this.extractFirstNumber(iorResponse1625);
          ior['1625'] = iorValue1625;
        }

        const bCursorResponse = await this.sendCommand(
          this.bCursorCommand,
          timeoutMs,
        );
        const aCursorResponse = await this.sendCommand(
          this.aCursorCommand,
          timeoutMs,
        );

        const bCursor = this.extractFirstNumber(bCursorResponse);
        const aCursor = this.extractFirstNumber(aCursorResponse);
        // length in kilometers
        const length =
          aCursor !== null && bCursor !== null
            ? Math.abs(bCursor - aCursor)
            : null;

        return {
          readiness: readyCheck,
          ior: ior,
          length: length,
        };
      }),
    );

    return {
      message: 'Skippy metrics with image executed successfully.',
      ior: metricsResult.ior,
      length: metricsResult.length,
      readiness: metricsResult.readiness,
    };
  }

  async runSkippyMetricsWithImage(
    runSkippyMetricsWithImageDto: RunSkippyMetricsWithImageDto,
  ) {
    const { timeoutMs, developerMode, testAt, cableType, skipPrediction } =
      runSkippyMetricsWithImageDto;
    const runId = `${Date.now()}-${randomUUID()}`;
    const loss: {
      '1310'?: number | null;
      '1550'?: number | null;
      '1625'?: number | null;
    } = {
      '1310': null,
      '1550': null,
      '1625': null,
    };

    if (developerMode) {
      return {
        message: 'Skippy metrics with image executed successfully.',
        runId,
        loss: {
          '1310': 0.15,
          '1550': 0.25,
          '1625': 0.35,
        },
        readiness: {
          ready: true,
          attempts: 1,
          raw: 'INITiate? response',
        },
        colorPrediction: {
          cableType,
          rois: {
            ribbon: [1521, 1560, 3674, 2466],
            fiber: [720, 1754, 1447, 2481],
            strand: [5071, 1747, 5713, 2381],
          },
          fiber: {
            color: 'Blue',
            confidence: 0.9761709570884705,
            top3: [
              {
                name: 'Blue',
                conf: 0.9761709570884705,
              },
              {
                name: 'Yellow',
                conf: 0.02356698177754879,
              },
              {
                name: 'Green',
                conf: 0.000038417812902480364,
              },
            ],
          },
          fiber_color: {
            color: 'Blue',
            confidence: 0.9761709570884705,
            top3: [
              {
                name: 'Blue',
                conf: 0.9761709570884705,
              },
              {
                name: 'Yellow',
                conf: 0.02356698177754879,
              },
              {
                name: 'Green',
                conf: 0.000038417812902480364,
              },
            ],
          },
          ribbon: {
            markings_score: 1,
            markings: 1,
          },
          strand: {
            color: 'White',
            confidence: 1,
            top3: [
              {
                name: 'White',
                conf: 1,
              },
              {
                name: 'Pink-Olive',
                conf: 6.640591632134374e-9,
              },
              {
                name: 'Slate',
                conf: 2.173974777974763e-9,
              },
            ],
          },
          tube_color: {
            color: 'Blue-Strip',
            confidence: 0,
          },
          status: 'success',
          validation: {
            status: 'failed',
            error:
              'Fiber Color Violation at DSC09178.JPG: Olive is not in the allowed list',
          },
        },
        savedFiles: {
          image: 'N/A in developer mode',
          record: 'N/A in developer mode',
        },
      };
    }

    const image = await this.fetchCapturedImage();

    await mkdir(this.runStorageDir, { recursive: true });

    const imageExtension = this.resolveImageExtension(
      image.originalname,
      image.mimetype,
    );
    const imageFileName = `${runId}${imageExtension}`;
    const imageFilePath = join(this.runStorageDir, imageFileName);

    await writeFile(imageFilePath, image.buffer);

    const metricsResult = await this.enqueueCommand(() =>
      this.withRealtimeStopped(timeoutMs, async () => {
        const readyCheck = await this.waitUntilOtdrReady(timeoutMs);
        if (testAt['1310']) {
          const lossResponse1310 = await this.sendCommand(
            this.lossAt1310Command,
            timeoutMs,
          );
          const lossValue1310 = this.extractFirstNumber(lossResponse1310);
          loss['1310'] = lossValue1310;
        }
        if (testAt['1550']) {
          const lossResponse1550 = await this.sendCommand(
            this.lossAt1550Command,
            timeoutMs,
          );
          const lossValue1550 = this.extractFirstNumber(lossResponse1550);
          loss['1550'] = lossValue1550;
        }
        if (testAt['1625']) {
          const lossResponse1625 = await this.sendCommand(
            this.lossAt1625Command,
            timeoutMs,
          );
          const lossValue1625 = this.extractFirstNumber(lossResponse1625);
          loss['1625'] = lossValue1625;
        }

        return {
          readiness: readyCheck,
          loss: loss,
        };
      }),
    );

    // The stored run image stays as captured; only the AI copy is compressed.
    // Manual mode records the losses and the photo without a colour prediction.
    const colorPrediction = skipPrediction
      ? {}
      : await this.predictIbrColor(compressImageForAi(image), cableType);
    const recordFileName = `${runId}.json`;
    const recordFilePath = join(this.runStorageDir, recordFileName);

    const record = {
      runId,
      loss: metricsResult.loss,
      readiness: metricsResult.readiness,
      colorPrediction,
      createdAt: new Date().toISOString(),
      image: {
        fileName: imageFileName,
        originalName: image.originalname,
        mimeType: image.mimetype,
        size: image.size,
      },
    };

    await writeFile(recordFilePath, JSON.stringify(record, null, 2), 'utf8');

    return {
      message: 'Skippy metrics with image executed successfully.',
      runId,
      loss: metricsResult.loss,
      readiness: metricsResult.readiness,
      colorPrediction: {
        cableType,
        ...colorPrediction,
      },
      savedFiles: {
        image: join('public', 'otdr-runs', imageFileName),
        record: join('public', 'otdr-runs', recordFileName),
      },
    };
  }

  /**
   * Developer-mode-only path: no camera server available, so the image comes
   * from a client-side file picker instead of `fetchCapturedImage()`. It is
   * still sent to the real AI color-prediction server so predictions reflect
   * an actual image rather than hardcoded dummy data.
   */
  async runSkippyMetricsWithUploadedImage(
    image: Express.Multer.File | undefined,
    dto: RunSkippyMetricsWithUploadedImageDto,
  ) {
    if (!image) {
      throw new BadRequestException('An image file is required.');
    }

    if (!image.mimetype?.startsWith('image/')) {
      throw new BadRequestException('Uploaded file must be an image.');
    }

    const { cableType, testAt, skipPrediction } = dto;
    const runId = `${Date.now()}-${randomUUID()}`;

    const uploadedImage: UploadedImageFile = {
      originalname: image.originalname,
      mimetype: image.mimetype,
      size: image.size,
      buffer: image.buffer,
    };

    await mkdir(this.runStorageDir, { recursive: true });

    const imageExtension = this.resolveImageExtension(
      uploadedImage.originalname,
      uploadedImage.mimetype,
    );
    const imageFileName = `${runId}${imageExtension}`;
    const imageFilePath = join(this.runStorageDir, imageFileName);

    await writeFile(imageFilePath, uploadedImage.buffer);

    const colorPrediction = skipPrediction
      ? {}
      : await this.predictIbrColor(
          compressImageForAi(uploadedImage),
          cableType,
        );

    const loss = {
      '1310': testAt['1310'] ? 0.15 : null,
      '1550': testAt['1550'] ? 0.25 : null,
      '1625': testAt['1625'] ? 0.35 : null,
    };

    const recordFileName = `${runId}.json`;
    const recordFilePath = join(this.runStorageDir, recordFileName);

    const record = {
      runId,
      loss,
      colorPrediction,
      createdAt: new Date().toISOString(),
      source: 'manual-upload-developer-mode',
      image: {
        fileName: imageFileName,
        originalName: uploadedImage.originalname,
        mimeType: uploadedImage.mimetype,
        size: uploadedImage.size,
      },
    };

    await writeFile(recordFilePath, JSON.stringify(record, null, 2), 'utf8');

    return {
      message:
        'Skippy metrics with uploaded image executed successfully (developer mode).',
      runId,
      loss,
      readiness: {
        ready: true,
        attempts: 1,
        raw: 'Simulated (no OTDR/camera server in developer mode)',
      },
      colorPrediction: {
        cableType,
        ...colorPrediction,
      },
      savedFiles: {
        image: join('public', 'otdr-runs', imageFileName),
        record: join('public', 'otdr-runs', recordFileName),
      },
    };
  }

  /**
   * The photo saved for a metrics run, so the client can attach it to the fiber
   * test it submits to the main server. Developer-mode runs without an attached
   * image have none (404).
   */
  async getRunImage(
    runId: string,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!RUN_ID_PATTERN.test(runId)) {
      throw new BadRequestException('Invalid run id.');
    }

    let record: { image?: { fileName?: unknown; mimeType?: unknown } };
    try {
      record = JSON.parse(
        await readFile(join(this.runStorageDir, `${runId}.json`), 'utf8'),
      ) as typeof record;
    } catch {
      throw new NotFoundException('No image was saved for this run.');
    }

    const fileName = record.image?.fileName;
    if (typeof fileName !== 'string' || basename(fileName) !== fileName) {
      throw new NotFoundException('No image was saved for this run.');
    }

    try {
      return {
        buffer: await readFile(join(this.runStorageDir, fileName)),
        mimeType:
          typeof record.image?.mimeType === 'string'
            ? record.image.mimeType
            : 'application/octet-stream',
      };
    } catch {
      throw new NotFoundException('Image file for this run is missing.');
    }
  }

  private async fetchCapturedImage(): Promise<UploadedImageFile> {
    const abortController = new AbortController();
    const timeout = setTimeout(() => {
      abortController.abort();
    }, this.captureImageTimeoutMs);

    let response: Response;

    try {
      response = await fetch(this.captureImageUrl, {
        method: 'GET',
        signal: abortController.signal,
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Unknown network error';

      throw new ServiceUnavailableException({
        message: 'Unable to fetch image from capture server.',
        reason,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text();

      throw new ServiceUnavailableException({
        message: 'Capture server returned a non-success response.',
        statusCode: response.status,
        reason: body || response.statusText,
      });
    }

    const contentType = response.headers.get('content-type') ?? '';
    const mimetype = contentType.split(';')[0].trim().toLowerCase();

    if (!mimetype.startsWith('image/')) {
      throw new BadRequestException(
        'Capture server response is not an image payload.',
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength <= 0) {
      throw new BadRequestException('Captured image is empty.');
    }

    return {
      originalname: `capture${this.resolveImageExtension('', mimetype)}`,
      mimetype,
      size: buffer.byteLength,
      buffer,
    };
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    await this.disconnect();
  }

  private async connect(createConnectionDto: CreateConnectionDto) {
    if (this.state === 'connected') {
      return {
        message: 'Already connected to OTDR.',
        status: this.getConnectionStatus(),
      };
    }

    if (this.state === 'connecting') {
      throw new ServiceUnavailableException('OTDR connection is in progress.');
    }

    this.config = {
      host: createConnectionDto.host ?? this.config.host,
      port: createConnectionDto.port ?? this.config.port,
      connectTimeoutMs:
        createConnectionDto.connectTimeoutMs ?? this.config.connectTimeoutMs,
      commandTimeoutMs:
        createConnectionDto.commandTimeoutMs ?? this.config.commandTimeoutMs,
    };

    if (!Number.isInteger(this.config.port) || this.config.port <= 0) {
      throw new BadRequestException('Port must be a positive integer.');
    }

    if (
      this.config.connectTimeoutMs <= 0 ||
      this.config.commandTimeoutMs <= 0
    ) {
      throw new BadRequestException(
        'Timeout values must be greater than zero.',
      );
    }

    this.state = 'connecting';

    try {
      const socket = await this.createConnectedSocket();
      this.socket = socket;
      this.state = 'connected';

      return {
        message: 'Connected to OTDR.',
        status: this.getConnectionStatus(),
      };
    } catch (error) {
      this.socket?.destroy();
      this.socket = null;
      this.state = 'disconnected';

      throw new InternalServerErrorException({
        message: 'Unable to connect to OTDR.',
        reason: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async disconnect() {
    if (!this.socket || this.state === 'disconnected') {
      this.state = 'disconnected';

      return {
        message: 'OTDR is already disconnected.',
        status: this.getConnectionStatus(),
      };
    }

    await new Promise<void>((resolve) => {
      const activeSocket = this.socket;

      if (!activeSocket) {
        resolve();
        return;
      }

      const finalize = () => {
        activeSocket.removeAllListeners();
        resolve();
      };

      activeSocket.once('close', finalize);
      activeSocket.end();

      setTimeout(() => {
        if (!activeSocket.destroyed) {
          activeSocket.destroy();
        }
      }, 250);
    });

    this.socket = null;
    this.state = 'disconnected';

    return {
      message: this.isShuttingDown
        ? 'OTDR disconnected during shutdown.'
        : 'Disconnected from OTDR.',
      status: this.getConnectionStatus(),
    };
  }

  private createConnectedSocket(): Promise<Socket> {
    return new Promise<Socket>((resolve, reject) => {
      const socket = new Socket();
      let settled = false;

      const fail = (error: Error) => {
        if (settled) {
          return;
        }

        settled = true;
        socket.removeAllListeners();
        socket.destroy();
        reject(error);
      };

      socket.setNoDelay(true);
      socket.setKeepAlive(true, 10000);
      socket.setTimeout(this.config.connectTimeoutMs);

      socket.once('timeout', () => fail(new Error('Connection timeout.')));
      socket.once('error', (error) => fail(error));

      socket.connect(this.config.port, this.config.host, () => {
        if (settled) {
          return;
        }

        settled = true;
        socket.removeAllListeners('timeout');
        socket.removeAllListeners('error');
        socket.setTimeout(0);

        socket.on('error', () => {
          this.state = 'disconnected';
          this.socket = null;
        });

        socket.on('close', () => {
          this.state = 'disconnected';
          this.socket = null;
        });

        resolve(socket);
      });
    });
  }

  private enqueueCommand<T>(commandFn: () => Promise<T>): Promise<T> {
    const run = this.commandChain.then(commandFn, commandFn);

    this.commandChain = run.then(
      () => undefined,
      () => undefined,
    );

    return run;
  }

  /**
   * Runs a test with real-time mode off: stops it before the test starts and
   * again once the test ends (also when it fails), so the OTDR is left idle.
   * Call it inside enqueueCommand so no other command runs in between.
   */
  private async withRealtimeStopped<T>(
    timeoutMs: number | undefined,
    testFn: () => Promise<T>,
  ): Promise<T> {
    await this.stopRealtime(timeoutMs, 'before test');

    try {
      return await testFn();
    } finally {
      await this.stopRealtime(timeoutMs, 'after test');
    }
  }

  /**
   * Never throws: a failed stop is logged and the test goes on, and
   * waitUntilOtdrReady still reports whether the OTDR became ready.
   */
  private async stopRealtime(timeoutMs: number | undefined, when: string) {
    try {
      const response = await this.sendCommand(
        this.stopRealtimeCommand,
        timeoutMs,
      );

      if (this.extractFirstNumber(response) !== 0) {
        this.logger.warn(
          `OTDR still busy after stopping real-time mode (${when}): ${response}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not stop OTDR real-time mode (${when}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async waitUntilOtdrReady(timeoutMs?: number) {
    const attempts = 5;
    let lastResponse = '';

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      lastResponse = await this.sendCommand(
        this.initiateStateCommand,
        timeoutMs,
      );
      const stateValue = this.extractFirstNumber(lastResponse);

      if (stateValue === 0) {
        return {
          ready: true,
          attempts: attempt,
          raw: lastResponse,
        };
      }

      if (attempt < attempts) {
        await this.delay(250);
      }
    }

    return {
      ready: false,
      attempts,
      raw: lastResponse,
    };
  }

  private extractFirstNumber(value: string): number | null {
    const match = value.match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/);

    if (!match) {
      return null;
    }

    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  private resolveImageExtension(
    originalname: string,
    mimetype: string,
  ): string {
    const fileExtension = extname(originalname || '').toLowerCase();

    if (fileExtension) {
      return fileExtension;
    }

    const byMimeType: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/bmp': '.bmp',
      'image/tiff': '.tiff',
    };

    return byMimeType[mimetype] ?? '.img';
  }

  private async predictIbrColor(
    image: UploadedImageFile,
    cableType: CableType,
  ): Promise<object> {
    const aiServerBaseUrl = this.aiServerDiscovery.getAiServerUrl();
    if (!this.aiServerDiscovery.isAiServerAvailable()) {
      this.logger.warn(
        `No active AI server was found via UDP discovery; requesting color prediction from fallback ${AI_SERVER_FALLBACK_URL}`,
      );
    }

    const predictPath =
      cableType === CableTypeEnum.IBR
        ? this.iBrPredictPath
        : cableType === CableTypeEnum.FLAT_RIBBON
          ? this.flatRibbonPredictPath
          : this.multiTubPredictPath;

    const formData = new FormData();
    const fileBytes = Uint8Array.from(image.buffer);
    const blob = new Blob([fileBytes], {
      type: image.mimetype || 'application/octet-stream',
    });
    formData.append('image', blob, image.originalname || 'capture.jpg');

    const abortController = new AbortController();
    const timeout = setTimeout(() => {
      abortController.abort();
    }, this.iBrPredictTimeoutMs);

    let response: Response;

    try {
      response = await fetch(`${aiServerBaseUrl}${predictPath}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
        },
        body: formData,
        signal: abortController.signal,
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Unknown network error';

      throw new ServiceUnavailableException({
        message: 'Unable to fetch color prediction from AI server.',
        reason,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text();

      throw new ServiceUnavailableException({
        message: 'AI server returned a non-success response.',
        statusCode: response.status,
        reason: body || response.statusText,
      });
    }

    const data = (await response.json()) as unknown;

    if (!data || typeof data !== 'object') {
      throw new InternalServerErrorException(
        'Invalid prediction payload returned by AI server.',
      );
    }

    return data;
  }

  private sendCommand(command: string, timeoutMs?: number): Promise<string> {
    if (!this.socket || this.state !== 'connected') {
      throw new ServiceUnavailableException('OTDR is not connected.');
    }

    const commandTimeoutMs = timeoutMs ?? this.config.commandTimeoutMs;

    if (commandTimeoutMs <= 0) {
      throw new BadRequestException(
        'Command timeout must be greater than zero.',
      );
    }

    return new Promise<string>((resolve, reject) => {
      const socket = this.socket;

      if (!socket) {
        reject(new ServiceUnavailableException('OTDR is not connected.'));
        return;
      }

      let buffer = '';

      const cleanup = () => {
        clearTimeout(timer);
        socket.off('data', onData);
        socket.off('error', onError);
        socket.off('close', onClose);
      };

      const onError = (error: Error) => {
        cleanup();
        reject(
          new ServiceUnavailableException({
            message: 'Failed while sending command to OTDR.',
            reason: error.message,
          }),
        );
      };

      const onClose = () => {
        cleanup();
        reject(new ServiceUnavailableException('OTDR connection closed.'));
      };

      const onData = (data: Buffer) => {
        buffer += data.toString('utf8');

        const lineEndIndex = buffer.search(/\r?\n/);
        if (lineEndIndex === -1) {
          return;
        }

        const response = buffer.slice(0, lineEndIndex).trim();
        cleanup();
        resolve(response);
      };

      const timer = setTimeout(() => {
        cleanup();
        reject(
          new ServiceUnavailableException(
            'Timed out waiting for OTDR response.',
          ),
        );
      }, commandTimeoutMs);

      socket.on('data', onData);
      socket.once('error', onError);
      socket.once('close', onClose);

      socket.write(`${command}\n`, 'utf8', (error) => {
        if (error) {
          onError(error);
        }
      });
    });
  }
}
