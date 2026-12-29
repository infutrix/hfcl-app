import * as React from "react"

import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"

export type Crumb = { label: string; href?: string }

/** Sticky top bar: brand and breadcrumb on the left, page actions (user, logout) on the right. */
export function AppHeader({ crumbs, children }: { crumbs: Crumb[]; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
      <div className="flex items-center gap-2">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand-soft ring-1 ring-border">
          <img src="/hfcl.png" alt="HFCL Logo" className="size-5 object-contain" />
        </div>
        <span className="text-sm font-semibold text-brand">HFCL OTDR</span>
      </div>
      <Separator orientation="vertical" className="my-4" />
      <Breadcrumb>
        <BreadcrumbList>
          {crumbs.map((crumb, index) => (
            <React.Fragment key={crumb.label}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {crumb.href ? (
                  <BreadcrumbLink href={crumb.href}>{crumb.label}</BreadcrumbLink>
                ) : (
                  <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </React.Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </header>
  )
}

/** The signed-in tester's name and role, shown in the top bar. */
export function UserInfo({ name, role }: { name?: string; role?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-medium">{name}</span>
      {role && <Badge variant="secondary">{role}</Badge>}
    </div>
  )
}

/** Page title (26px semibold) with a one-line muted description and optional actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.625rem] leading-tight font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
