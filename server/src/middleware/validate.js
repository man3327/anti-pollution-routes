const { z } = require('zod');

const pointSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  label: z.string().trim().max(200).optional(),
});

const activityEnum = z.enum(['commute', 'cycling', 'walking', 'running']);

const schemas = {
  register: z.object({
    name: z.string().trim().max(80).optional().default(''),
    email: z.string().trim().email('Valid email is required'),
    password: z.string().min(6, 'Password must be at least 6 characters').max(128),
    preferredActivity: activityEnum.optional(),
    tzOffsetMin: z.coerce.number().int().min(-720).max(840).optional(),
  }),

  login: z.object({
    email: z.string().trim().email('Valid email is required'),
    password: z.string().min(1, 'Password is required').max(128),
  }),

  demo: z.object({
    tzOffsetMin: z.coerce.number().int().min(-720).max(840).optional(),
  }),

  updateProfile: z.object({
    name: z.string().trim().min(1).max(80).optional(),
    notify: z.boolean().optional(),
    preferredActivity: activityEnum.optional(),
    alertThreshold: z.coerce.number().min(0).max(100).optional(),
    preferredWindow: z
      .object({
        startHour: z.coerce.number().int().min(0).max(23),
        endHour: z.coerce.number().int().min(0).max(23),
      })
      .optional(),
    tzOffsetMin: z.coerce.number().int().min(-720).max(840).optional(),
  }),

  discoverRoutes: z.object({
    origin: pointSchema,
    destination: pointSchema,
    activity: activityEnum.optional().default('commute'),
    preferLongClean: z.boolean().optional().default(false),
  }),

  discoverLoops: z.object({
    center: pointSchema,
    activity: activityEnum.optional().default('walking'),
    distanceKm: z.coerce.number().min(1).max(25).optional().default(3),
  }),

  createRoute: z.object({
    name: z.string().trim().min(1, 'Route name is required').max(120),
    activity: activityEnum.optional(),
    origin: pointSchema,
    destination: pointSchema,
    geometry: z.array(z.tuple([z.number(), z.number()])).max(5000).optional(),
    distanceKm: z.coerce.number().min(0).max(500).nullable().optional(),
    durationMin: z.coerce.number().min(0).max(5000).nullable().optional(),
    isLoop: z.boolean().optional(),
  }),

  updateRoute: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    activity: activityEnum.optional(),
  }),

  telemetryQuery: z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    activity: activityEnum.optional(),
  }),
};

const formatIssues = (issues) =>
  issues.map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`).join('; ');

const validateBody = (schema) => (req, res, next) => {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: formatIssues(parsed.error.issues) });
  }
  req.body = parsed.data;
  next();
};

const validateQuery = (schema) => (req, res, next) => {
  const parsed = schema.safeParse(req.query ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: formatIssues(parsed.error.issues) });
  }
  req.validatedQuery = parsed.data;
  next();
};

module.exports = { schemas, validateBody, validateQuery };
