import {
  extendZodWithOpenApi,
  OpenApiGeneratorV3,
  OpenAPIRegistry,
} from '@asteasolutions/zod-to-openapi';
import {
  CATEGORY_KEYS,
  CITY_KEYS,
  LISTING_CONDITIONS,
  LISTING_STATUSES,
  PAGE_SIZE_MAX,
  createListingSchema,
  idParamsSchema,
  listListingsQuerySchema,
  myListingsQuerySchema,
  photoParamsSchema,
  z,
  type ListingCardDto,
  type ListingDetailDto,
  type ListingPhotoDto,
} from '@jotia/shared';

// The OpenAPI 3 document of the public API, GENERATED from the same Zod schemas that validate the
// requests (shared/src/listings.ts). Change a schema → the documentation changes by itself.
// Response shapes are Zod schemas too; `satisfies z.ZodType<...Dto>` makes TypeScript refuse to
// compile if one of them drifts away from the DTO interface the service really returns.

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

// ---------- security + errors ----------

const apiKeyAuth = registry.registerComponent('securitySchemes', 'ApiKeyAuth', {
  type: 'apiKey',
  in: 'header',
  name: 'X-API-Key',
  description: 'Your API key (create one in Settings → API keys). Cookies are never accepted.',
});
void apiKeyAuth;

const errorSchema = registry.register(
  'Error',
  z.object({
    error: z.object({
      code: z.string().openapi({ example: 'NOT_FOUND' }),
      message: z.string().openapi({ example: 'Not found' }),
      fields: z.record(z.string(), z.string()).optional(),
      details: z.record(z.string(), z.string()).optional(),
    }),
  }),
);

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: errorSchema } },
});

const commonErrors = {
  401: errorResponse('INVALID_API_KEY: missing, unknown or revoked key'),
  429: {
    description: 'RATE_LIMITED: more than 60 requests in a minute with this key',
    headers: {
      'Retry-After': {
        description: 'Seconds to wait before the next request',
        schema: { type: 'integer' as const },
      },
    },
    content: { 'application/json': { schema: errorSchema } },
  },
};
const validationError = errorResponse(
  'VALIDATION_FAILED: bad input, one code per field in `fields`',
);
const notFoundError = errorResponse('NOT_FOUND: does not exist, or is not yours');
const conflictError = errorResponse(
  'Wrong state: LISTING_NOT_EDITABLE, INVALID_LISTING_STATE or PHOTO_LIMIT',
);

// ---------- response schemas (same shape as the DTO interfaces) ----------

const listingCardSchema = registry.register(
  'ListingCard',
  z.object({
    id: z.uuid(),
    title: z.string(),
    price: z.number().int().openapi({ description: 'Whole MAD' }),
    negotiable: z.boolean(),
    condition: z.enum(LISTING_CONDITIONS),
    status: z.enum(LISTING_STATUSES),
    categoryKey: z.string(),
    cityKey: z.string(),
    thumbUrl: z.string().nullable(),
    createdAt: z.string(),
  }) satisfies z.ZodType<ListingCardDto>,
);

const photoSchema = registry.register(
  'ListingPhoto',
  z.object({
    id: z.uuid(),
    url: z.string(),
    thumbUrl: z.string(),
  }) satisfies z.ZodType<ListingPhotoDto>,
);

const listingDetailSchema = registry.register(
  'ListingDetail',
  z.object({
    ...listingCardSchema.shape,
    description: z.string(),
    photos: z.array(photoSchema),
    seller: z.object({
      id: z.uuid(),
      username: z.string(),
      avatarUrl: z.string().nullable(),
      memberSince: z.string(),
    }),
    favoriteCount: z.number().int(),
    isFavorite: z.boolean(),
    isOwner: z.boolean(),
    canRate: z.boolean(),
    myRating: z
      .object({
        id: z.uuid(),
        stars: z.number().int(),
        comment: z.string().nullable(),
        createdAt: z.string(),
      })
      .nullable(),
    updatedAt: z.string(),
  }) satisfies z.ZodType<ListingDetailDto>,
);

const pageOf = (name: string, item: z.ZodType) =>
  registry.register(
    name,
    z.object({
      items: z.array(item),
      page: z.number().int(),
      pageSize: z.number().int().max(PAGE_SIZE_MAX),
      total: z.number().int(),
    }),
  );
const listingPageSchema = pageOf('ListingPage', listingCardSchema);

const listsSchema = registry.register(
  'Lists',
  z.object({
    categories: z.array(z.enum(CATEGORY_KEYS)),
    cities: z.array(z.enum(CITY_KEYS)),
    conditions: z.array(z.enum(LISTING_CONDITIONS)),
  }),
);

const json = (schema: z.ZodType) => ({ 'application/json': { schema } });
const security = [{ ApiKeyAuth: [] }];

// ---------- paths ----------

const base = '/api/public/v1';

registry.registerPath({
  method: 'get',
  path: '/listings',
  tags: ['Listings'],
  summary: 'Search listings',
  description:
    'Visible listings (AVAILABLE or RESERVED) with the same filters as the website search.',
  security,
  request: { query: listListingsQuerySchema },
  responses: {
    200: { description: 'A page of listings', content: json(listingPageSchema) },
    400: validationError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'post',
  path: '/listings',
  tags: ['Listings'],
  summary: 'Create a listing',
  description: 'Creates a listing owned by the key owner. Add photos afterwards.',
  security,
  request: { body: { required: true, content: json(createListingSchema) } },
  responses: {
    201: { description: 'The new listing', content: json(listingDetailSchema) },
    400: validationError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'get',
  path: '/listings/{id}',
  tags: ['Listings'],
  summary: 'Get one listing',
  description: 'Visible listings, plus your own listings in any state.',
  security,
  request: { params: idParamsSchema },
  responses: {
    200: { description: 'The listing', content: json(listingDetailSchema) },
    400: validationError,
    404: notFoundError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'put',
  path: '/listings/{id}',
  tags: ['Listings'],
  summary: 'Replace a listing',
  description:
    'Full replacement: send every field (same body as POST). Only the owner, only while AVAILABLE or RESERVED. Photos are not touched.',
  security,
  request: { params: idParamsSchema, body: { required: true, content: json(createListingSchema) } },
  responses: {
    200: { description: 'The updated listing', content: json(listingDetailSchema) },
    400: validationError,
    404: notFoundError,
    409: conflictError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'delete',
  path: '/listings/{id}',
  tags: ['Listings'],
  summary: 'Remove a listing',
  description: 'The listing becomes REMOVED (final): its photos and favorites are deleted.',
  security,
  request: { params: idParamsSchema },
  responses: {
    204: { description: 'Removed' },
    400: validationError,
    404: notFoundError,
    409: conflictError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'post',
  path: '/listings/{id}/photos',
  tags: ['Photos'],
  summary: 'Upload a photo',
  description:
    'JPEG, PNG or WebP, 5 MB max, 5 photos per listing. Re-encoded to WebP by the server.',
  security,
  request: {
    params: idParamsSchema,
    body: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            required: ['photo'],
            properties: { photo: { type: 'string', format: 'binary' } },
          },
        },
      },
    },
  },
  responses: {
    201: { description: 'The stored photo', content: json(photoSchema) },
    400: validationError,
    404: notFoundError,
    409: conflictError,
    413: errorResponse('PAYLOAD_TOO_LARGE'),
    415: errorResponse('UNSUPPORTED_MEDIA_TYPE'),
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'delete',
  path: '/listings/{id}/photos/{photoId}',
  tags: ['Photos'],
  summary: 'Delete a photo',
  security,
  request: { params: photoParamsSchema },
  responses: {
    204: { description: 'Deleted' },
    400: validationError,
    404: notFoundError,
    409: conflictError,
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'get',
  path: '/categories',
  tags: ['Lists'],
  summary: 'Categories, cities and conditions',
  description: 'The fixed lists, as keys (translate them in your own client).',
  security,
  responses: {
    200: { description: 'The lists', content: json(listsSchema) },
    ...commonErrors,
  },
});

registry.registerPath({
  method: 'get',
  path: '/me/listings',
  tags: ['Listings'],
  summary: 'My listings',
  description: "The key owner's listings in any state, newest first. Optional `status` filter.",
  security,
  request: { query: myListingsQuerySchema },
  responses: {
    200: { description: 'A page of listings', content: json(listingPageSchema) },
    400: validationError,
    ...commonErrors,
  },
});

let cached: ReturnType<OpenApiGeneratorV3['generateDocument']> | undefined;

export function openApiDocument() {
  cached ??= new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'jotia public API',
      version: '1.0.0',
      description:
        'Read and manage your jotia listings from your own scripts.\n\n' +
        '- Authentication: header `X-API-Key` (create a key in Settings → API keys). Cookies are ignored.\n' +
        '- Rate limit: 60 requests per minute per key; over the limit you get `429` and a `Retry-After` header.\n' +
        '- Errors: `{ "error": { "code", "message", "fields?" } }`, the code is stable, the message is for developers.',
    },
    servers: [{ url: base }],
  });
  return cached;
}
