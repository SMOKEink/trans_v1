import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from './openapi';

// Documentation routes: public, no key needed.
//   GET /api/public/v1/openapi.json   the generated OpenAPI 3 document
//   GET /api/public/docs/             Swagger UI (reads that JSON; "Authorize" takes the key)
//
// Swagger UI works under our strict Content Security Policy as it is: swagger-ui-express serves
// its own script files (including the small init script) from /docs/, so no inline script and no
// CSP change are needed. Only `style-src 'unsafe-inline'` (already allowed globally) is used.
export const docsRouter = Router();

docsRouter.get('/v1/openapi.json', (_req, res) => {
  res.json(openApiDocument());
});

docsRouter.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(undefined, {
    customSiteTitle: 'jotia API',
    swaggerOptions: { url: '/api/public/v1/openapi.json', persistAuthorization: false },
  }),
);
