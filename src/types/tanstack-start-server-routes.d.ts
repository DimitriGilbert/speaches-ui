/**
 * Type augmentation for TanStack Start's route-level `server.handlers` API.
 *
 * The runtime (Vite build + Start plugin) fully supports defining HTTP method
 * handlers on a file route via the `server.handlers` option, and `pnpm build`
 * compiles these routes correctly. However, in the current installed versions
 * (`@tanstack/react-start` ~1.168 / `@tanstack/router-core` ~1.171) the
 * `server` property is not statically declared on the route options type that
 * `tsc` resolves, so `pnpm check-types` flags it as an unknown property.
 *
 * This ambient declaration merges `server` into the route options extension
 * interface so `tsc` accepts the documented pattern. It is type-only (erased at
 * build) and widens nothing else: it only adds the one optional `server` key.
 *
 * See: https://tanstack.com/start/latest/docs/framework/react/guide/server-routes
 */
import type {
  ServerRouteMiddlewares,
  ServerRouteHandlers,
} from '@tanstack/react-start'

declare module '@tanstack/router-core' {
  interface UpdatableRouteOptionsExtensions {
    server?: {
      middlewares?: ServerRouteMiddlewares
      handlers: ServerRouteHandlers
    }
  }
}
