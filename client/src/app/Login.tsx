import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { LoginFormSchema, type LoginFormInput } from "@/lib/types/auth"
import { Mail, Lock, EyeOff, Eye, Loader2, ShieldCheck, BarChart2, Activity } from "lucide-react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useLogin } from "@/hooks/use-auth"

export default function Login() {
  const login = useLogin()

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<LoginFormInput>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: "",
      password: "",
      keepSignedIn: true,
      showPassword: false,
    },
  })

  const showPassword = watch("showPassword")

  const onSubmit = (values: LoginFormInput) => {
    login.mutate({ email: values.email, password: values.password })
  }

  return (
    <div className="flex min-h-svh">
      {/* Left Panel */}
      <div className="hidden flex-col justify-between bg-brand-soft p-10 text-brand lg:flex lg:w-[46%]">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-card shadow-card ring-1 ring-border">
            <img src="/hfcl.png" alt="HFCL Logo" width={24} height={24} />
          </div>
          <div className="flex flex-col gap-0.5">
            <p className="text-sm leading-none font-semibold tracking-wide">HFCL OTDR</p>
            <p className="text-[10px] tracking-widest text-muted-foreground">ADMIN CONSOLE</p>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <h1 className="max-w-md text-4xl leading-tight font-semibold tracking-tight">
            Centralized control for OFC test operations across plants.
          </h1>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Real-time OTDR monitoring, version-controlled cable profiles, and end-to-end QC traceability - built for
            HFCL manufacturing.
          </p>

          <div className="flex gap-3 pt-2">
            <div className="flex flex-col items-start gap-1 rounded-lg bg-card px-4 py-3 shadow-card ring-1 ring-border">
              <BarChart2 className="size-4 text-muted-foreground" />
              <span className="text-xs font-semibold">4 Plants</span>
            </div>
            <div className="flex flex-col items-start gap-1 rounded-lg bg-card px-4 py-3 shadow-card ring-1 ring-border">
              <Activity className="size-4 text-muted-foreground" />
              <span className="text-xs font-semibold">22 Devices</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">© 2026 HFCL Limited · Optical Fiber Cable Division</p>
      </div>

      {/* Right Panel */}
      <div className="flex flex-1 flex-col items-center justify-center bg-background p-6 md:p-10">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-[1.625rem] leading-tight">Sign in</CardTitle>
            <CardDescription className="text-sm">
              Use your HFCL corporate credentials to access the console.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} noValidate>
              <FieldGroup>
                <Field data-invalid={!!errors.email || undefined}>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <InputGroup className="h-9">
                    <InputGroupAddon>
                      <Mail />
                    </InputGroupAddon>
                    <Controller
                      name="email"
                      control={control}
                      render={({ field }) => (
                        <InputGroupInput
                          id="email"
                          placeholder="you@hfcl.com"
                          aria-invalid={!!errors.email || undefined}
                          aria-describedby={errors.email ? "email-error" : undefined}
                          {...field}
                        />
                      )}
                    />
                  </InputGroup>
                  {errors.email && <FieldError id="email-error">{errors.email.message}</FieldError>}
                </Field>

                <Field data-invalid={!!errors.password || undefined}>
                  <div className="flex items-center justify-between">
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <Button type="button" variant="link" size="sm" className="h-auto px-0">
                      Forgot?
                    </Button>
                  </div>
                  <InputGroup className="h-9">
                    <InputGroupAddon>
                      <Lock />
                    </InputGroupAddon>
                    <Controller
                      name="password"
                      control={control}
                      render={({ field }) => (
                        <InputGroupInput
                          id="password"
                          type={showPassword ? "text" : "password"}
                          aria-invalid={!!errors.password || undefined}
                          aria-describedby={errors.password ? "password-error" : undefined}
                          {...field}
                        />
                      )}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        onClick={() =>
                          setValue("showPassword", !showPassword, {
                            shouldDirty: false,
                            shouldTouch: false,
                            shouldValidate: false,
                          })
                        }
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff /> : <Eye />}
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  {errors.password && <FieldError id="password-error">{errors.password.message}</FieldError>}
                </Field>

                <div className="flex items-center justify-between">
                  <Field orientation="horizontal" className="w-auto">
                    <Controller
                      name="keepSignedIn"
                      control={control}
                      render={({ field }) => (
                        <Checkbox
                          id="keep-signed-in"
                          checked={!!field.value}
                          onCheckedChange={(val) => field.onChange(val === true)}
                        />
                      )}
                    />
                    <FieldLabel htmlFor="keep-signed-in" className="font-normal">
                      Keep me signed in
                    </FieldLabel>
                  </Field>
                  <span className="text-xs text-muted-foreground">v 2.4.1</span>
                </div>

                <Button type="submit" size="lg" disabled={login.isPending} className="h-9 w-full">
                  {login.isPending ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" /> Signing in...
                    </>
                  ) : (
                    "Sign in to console"
                  )}
                </Button>

                <Alert>
                  <ShieldCheck />
                  <AlertDescription>
                    Restricted system. All access is logged and monitored for compliance with HFCL IT security policy.
                  </AlertDescription>
                </Alert>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
