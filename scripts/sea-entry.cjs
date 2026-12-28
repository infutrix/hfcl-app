'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parse } = require('dotenv');
const { getAsset, getAssetKeys } = require('node:sea');

function loadEmbeddedEnvironment() {
  const assetName = 'config/server.env';
  if (!getAssetKeys().includes(assetName)) return;

  // Load before requiring Nest: discovery constants read process.env while
  // their modules are evaluated. Explicit process environment values retain
  // precedence, allowing administrators to override a packaged setting.
  const values = parse(Buffer.from(getAsset(assetName)));
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function extractFrontend() {
  const frontendKeys = getAssetKeys().filter((key) => key.startsWith('frontend/'));
  if (frontendKeys.length === 0) {
    throw new Error('No embedded frontend assets were found.');
  }

  const version = crypto
    .createHash('sha256')
    .update(frontendKeys.join('\n'))
    .update(Buffer.from(getAsset('frontend/index.html')))
    .digest('hex')
    .slice(0, 16);
  const root = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'HFCL',
    'hfcl-app',
    version,
  );
  const marker = path.join(root, '.complete');

  if (!fs.existsSync(marker)) {
    for (const key of frontendKeys) {
      const output = path.join(root, ...key.slice('frontend/'.length).split('/'));
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, Buffer.from(getAsset(key)));
    }
    fs.writeFileSync(marker, version, 'utf8');
  }
  return root;
}

/**
 * Starts the embedded camera capture server (camera-api.exe) in this console
 * window. It is extracted once per version to %LOCALAPPDATA%\HFCL\camera-api.
 * Set HFCL_START_CAMERA=false (server .env or environment) to skip it on PCs
 * without a camera. If a camera server is already running, the new copy sees
 * it on its port and exits on its own.
 */
function startCameraServer() {
  const assetName = 'bin/camera-api.exe';
  if (!getAssetKeys().includes(assetName)) return;
  if (/^(0|false|no|off)$/i.test(process.env.HFCL_START_CAMERA || '')) {
    console.log('Camera server disabled (HFCL_START_CAMERA).');
    return;
  }

  const bytes = Buffer.from(getAsset(assetName));
  const version = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const directory = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'HFCL',
    'camera-api',
    version,
  );
  const executable = path.join(directory, 'camera-api.exe');

  if (!fs.existsSync(executable) || fs.statSync(executable).size !== bytes.length) {
    fs.mkdirSync(directory, { recursive: true });
    const temporary = `${executable}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, bytes);
    fs.renameSync(temporary, executable);
  }

  const camera = spawn(executable, [], { stdio: 'inherit', env: process.env });
  camera.on('error', (error) => {
    console.error('Camera server could not start:', error.message);
  });
  camera.on('exit', (code) => {
    if (code) console.error(`Camera server stopped with exit code ${code}.`);
  });
  // Don't keep this process alive just for the camera; stop it when we exit.
  camera.unref();
  process.on('exit', () => {
    if (camera.exitCode === null) camera.kill();
  });
}

async function start() {
  loadEmbeddedEnvironment();
  try {
    startCameraServer();
  } catch (error) {
    console.error('Camera server could not start:', error);
  }
  const frontendDir = extractFrontend();
  process.env.HFCL_FRONTEND_DIR = frontendDir;
  process.env.HFCL_RUNTIME_DATA_DIR = path.dirname(frontendDir);
  process.env.HFCL_SEA_BOOTSTRAP = '1';
  const { bootstrap } = require('../server/dist/main.js');
  await bootstrap();
}

start().catch((error) => {
  console.error('HFCL application failed to start:', error);
  process.exitCode = 1;
});
