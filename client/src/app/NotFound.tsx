import { FileQuestion } from "lucide-react"

import { AppHeader } from "@/components/app-header"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

const NotFound = () => {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader crumbs={[{ label: "Home", href: "/" }, { label: "Not found" }]} />
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestion />
            </EmptyMedia>
            <EmptyTitle>404</EmptyTitle>
            <EmptyDescription>Oops! Page not found</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" asChild>
              <a href="/">Return to Home</a>
            </Button>
          </EmptyContent>
        </Empty>
      </main>
    </div>
  )
}

export default NotFound
