import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import {
  resolvePublicRedirectUrl,
  supabaseEnabled,
  supabaseSignIn,
  supabaseSignUp,
  supabaseVerifyTokenHash,
  supabaseVerifyUserToken,
} from './server/supabase.ts';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { getDb, seedDatasetIfEmpty } from './server/db.ts';
import {
  createEvalUserAndToken,
  loginUser,
  registerUser,
  requireAuth,
  revokeSessionToken,
  sessionForEmail,
  updateUserProfile,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getCart,
  getMenu,
  getOrder,
  getOrderEvents,
  getRestaurantDetails,
  getUserPreferences,
  listAllCitiesAndCuisines,
  listOrders,
  orderEventsBus,
  placeOrder,
  previewOrder,
  removeCartItem,
  searchRestaurantsAndDishes,
  updateCartItem,
} from './server/commerce.ts';
import {
  DEFAULT_GROQ_MODEL,
  appendConversationMessage,
  createConversation,
  deleteConversation,
  getActiveGroqModel,
  getConversationMessages,
  listConversations,
  runGenieTurn,
} from './server/agent.ts';
import { handleMcpRequest } from './server/mcp.ts';
import { retrieveSemanticDishBoosts } from './server/rag.ts';
import { createRateLimiter, getActiveEncryptionKey, logEvent } from './server/security.ts';
import {
  AddCartItemSchema,
  AppError,
  CancelOrderSchema,
  ERROR_CODES,
  EvalTokenSchema,
  LoginSchema,
  OrderPreviewSchema,
  PlaceOrderSchema,
  ProfileUpdateSchema,
  RegisterSchema,
  UpdateCartItemSchema,
  normalizeDiet,
} from './server/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  // Fail fast in production if ENCRYPTION_KEY is missing; initialize persisted dev key otherwise.
  getActiveEncryptionKey();
  const db = getDb();
  const seedInfo = seedDatasetIfEmpty(db);
  logEvent('info', 'database_ready', seedInfo);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 180 });
  app.use('/api', apiLimiter);

  // Health & catalog meta
  app.get('/api/health', (_req, res) => {
    const meta = listAllCitiesAndCuisines();
    res.json({
      success: true,
      data: {
        status: 'ok',
        groq_configured: Boolean(process.env.GROQ_API_KEY?.trim()),
        ai_provider: process.env.GROQ_API_KEY?.trim() ? 'groq' : 'none',
        groq_model: process.env.GROQ_API_KEY?.trim() ? getActiveGroqModel() : DEFAULT_GROQ_MODEL,
        mcp_endpoint: '/mcp',
        ...meta,
      },
    });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({ success: true, data: listAllCitiesAndCuisines() });
  });

  // =========================================================================
  // AUTH & EVALUATION TOKEN ENDPOINTS
  // =========================================================================
  app.post('/api/eval/token', (req, res, next) => {
    try {
      const parsed = EvalTokenSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, parsed.error.issues[0]?.message || 'Invalid input.', 400);
      }
      const { token, user, expires_at } = createEvalUserAndToken(parsed.data);
      logEvent('info', 'eval_token_issued', { user_id: user.id, city: user.city, diet: user.diet });
      res.status(201).json({
        token,
        expires_at,
        user: {
          id: user.id,
          city: user.city,
          diet: user.diet,
          allergens: user.allergens,
          default_budget: user.default_budget,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const parsed = RegisterSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          parsed.error.issues[0]?.message || 'Invalid registration data.',
          400,
        );
      }
      if (supabaseEnabled()) {
        const { password, email, ...profile } = parsed.data;
        const redirectTo = resolvePublicRedirectUrl({
          origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
          proto:
            typeof req.headers['x-forwarded-proto'] === 'string'
              ? req.headers['x-forwarded-proto']
              : req.protocol,
          host:
            typeof req.headers['x-forwarded-host'] === 'string'
              ? req.headers['x-forwarded-host']
              : req.get('host'),
        });
        try {
          const sb = await supabaseSignUp(email, password, profile, redirectTo);
          if (!sb.access_token) {
            throw new AppError(
              ERROR_CODES.UNAUTHORIZED,
              'Account created! Check your email to confirm your account, then sign in.',
              401,
            );
          }
          const existingLocal = sessionForEmail(email);
          const result = existingLocal ?? registerUser(parsed.data);
          res.status(201).json({ success: true, data: result });
          return;
        } catch (sbErr) {
          const isRateLimit =
            sbErr instanceof AppError &&
            (sbErr.statusCode === 429 ||
              sbErr.code === ERROR_CODES.RATE_LIMITED ||
              sbErr.message.toLowerCase().includes('rate limit'));
          if (!isRateLimit) throw sbErr;
          logEvent('warn', 'supabase_email_rate_limited_local_signup', {
            email_domain: email.split('@')[1] || 'unknown',
          });
          // Supabase's built-in mailer is globally rate-limited; create the account locally with scrypt hashing.
          const result = registerUser(parsed.data);
          res.status(201).json({ success: true, data: result });
          return;
        }
      }
      const result = registerUser(parsed.data);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/supabase-confirm', async (req, res, next) => {
    try {
      if (!supabaseEnabled()) {
        throw new AppError(
          ERROR_CODES.UNAUTHORIZED,
          'Supabase email confirmation is not enabled on this server.',
          400,
        );
      }
      const ConfirmSchema = z
        .object({
          access_token: z.string().min(10).max(4096).optional(),
          token_hash: z.string().min(8).max(512).optional(),
          type: z.enum(['signup', 'email', 'invite', 'magiclink', 'recovery']).optional(),
        })
        .refine((v) => Boolean(v.access_token || v.token_hash), {
          message: 'Missing confirmation token.',
        });
      const parsed = ConfirmSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          parsed.error.issues[0]?.message || 'Invalid confirmation payload.',
          400,
        );
      }

      const sbUser = parsed.data.access_token
        ? await supabaseVerifyUserToken(parsed.data.access_token)
        : await supabaseVerifyTokenHash(parsed.data.token_hash!, parsed.data.type ?? 'signup');

      const email = String(sbUser.email || '').trim().toLowerCase();
      if (!email) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Confirmed account email is missing.', 401);
      }

      let result = sessionForEmail(email);
      if (!result) {
        const metaProfile = (sbUser.user_metadata?.profile ?? {}) as Record<string, unknown>;
        const randomPassword = crypto.randomBytes(24).toString('base64url');
        const profileParsed = RegisterSchema.safeParse({
          ...metaProfile,
          email,
          password: randomPassword,
        });
        if (!profileParsed.success) {
          throw new AppError(
            ERROR_CODES.INVALID_INPUT,
            'Confirmed account profile could not be initialized. Please create your profile.',
            400,
          );
        }
        result = registerUser(profileParsed.data);
      }

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = LoginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          parsed.error.issues[0]?.message || 'Enter a valid email and password.',
          400,
        );
      }
      const { email, password } = parsed.data;
      let result;
      if (supabaseEnabled()) {
        try {
          const sb = await supabaseSignIn(email, password);
          result = sessionForEmail(email);
          if (!result) {
            const profile = RegisterSchema.safeParse({
              ...(sb.user?.user_metadata?.profile ?? {}),
              email,
              password,
            });
            if (!profile.success) {
              throw new AppError(
                ERROR_CODES.UNAUTHORIZED,
                'No Twiggy profile found for this email. Please create an account.',
                401,
              );
            }
            result = registerUser(profile.data);
          }
        } catch (sbErr) {
          // If the user registered locally with a verified scrypt password hash, allow sign-in safely.
          try {
            result = loginUser(email, password);
          } catch {
            throw sbErr;
          }
        }
      } else {
        result = loginUser(email, password);
      }
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.rawToken) revokeSessionToken(req.rawToken);
    res.json({ success: true, data: { logged_out: true } });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: { user: req.user } });
  });

  app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = ProfileUpdateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, parsed.error.issues[0]?.message || 'Invalid profile data.', 400);
      }
      const updated = updateUserProfile(req.user!.id, parsed.data);
      res.json({ success: true, data: { user: updated } });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: { preferences: getUserPreferences(req.user!.id) } });
  });

  // =========================================================================
  // RESTAURANTS & MENUS (public discovery, personalized when Bearer provided)
  // =========================================================================
  app.get('/api/restaurants', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = req.query;
      const searchQuery = typeof q.q === 'string' ? q.q : typeof q.search === 'string' ? q.search : undefined;
      const rag = searchQuery ? await retrieveSemanticDishBoosts(searchQuery) : undefined;
      const dietParam = typeof q.diet === 'string' ? normalizeDiet(q.diet) : q.jain === 'true' ? 'jain' : q.veg === 'true' ? 'veg' : undefined;
      const excludeAllergens =
        typeof q.exclude_allergens === 'string'
          ? q.exclude_allergens.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined;

      const data = searchRestaurantsAndDishes(
        null,
        {
          city: typeof q.city === 'string' && q.city !== 'All' ? q.city : undefined,
          cuisine: typeof q.cuisine === 'string' && q.cuisine !== 'All' ? q.cuisine : undefined,
          diet: dietParam,
          minimum_rating: q.min_rating ? Number(q.min_rating) : undefined,
          max_price: q.max_price ? Number(q.max_price) : undefined,
          max_eta_minutes: q.max_eta ? Number(q.max_eta) : undefined,
          only_open: q.include_closed === 'true' ? false : true,
          excluded_allergens: excludeAllergens,
          search_query: searchQuery,
          limit: q.limit ? Number(q.limit) : 40,
          dish_limit_per_restaurant: 4,
        },
        rag?.boosts,
      );
      res.json({ success: true, data: { ...data, retrieval_method: rag?.method ?? 'sql' } });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/restaurants/:id', (req, res, next) => {
    try {
      const data = getRestaurantDetails(String(req.params.id), null);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/restaurants/:id/menu', (req, res, next) => {
    try {
      const q = req.query;
      const excludeAllergens =
        typeof q.exclude_allergens === 'string'
          ? q.exclude_allergens.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined;
      const data = getMenu(String(req.params.id), null, {
        category: typeof q.category === 'string' ? q.category : undefined,
        max_price: q.max_price ? Number(q.max_price) : undefined,
        veg_only: q.veg === 'true',
        jain_only: q.jain === 'true',
        spice_level: q.spice_level !== undefined ? Number(q.spice_level) : undefined,
        exclude_allergens: excludeAllergens,
        min_rating: q.min_rating ? Number(q.min_rating) : undefined,
        only_available: q.include_unavailable === 'true' ? false : true,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // CART
  // =========================================================================
  app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: getCart(req.user!) });
  });

  app.post('/api/cart/items', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = AddCartItemSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, parsed.error.issues[0]?.message || 'Invalid cart item.', 400);
      }
      const cart = addToCart(req.user!, parsed.data);
      res.status(201).json({ success: true, data: cart });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = UpdateCartItemSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, parsed.error.issues[0]?.message || 'Invalid quantity.', 400);
      }
      const cart = updateCartItem(
        req.user!,
        String(req.params.id),
        parsed.data.quantity,
        parsed.data.special_instructions,
      );
      res.json({ success: true, data: cart });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const cart = removeCartItem(req.user!, String(req.params.id));
      res.json({ success: true, data: cart });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: clearCart(req.user!) });
  });

  // =========================================================================
  // ORDERS & LIVE TRACKING SSE
  // =========================================================================
  app.post('/api/orders/preview', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = OrderPreviewSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, parsed.error.issues[0]?.message || 'Invalid preview request.', 400);
      }
      const preview = previewOrder(req.user!, parsed.data);
      res.json({ success: true, data: preview });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = PlaceOrderSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, 'A valid confirmation_id is required.', 400);
      }
      const order = placeOrder(req.user!, parsed.data);
      // Optionally log confirmation in active conversation if supplied
      const convId = typeof req.body?.conversation_id === 'string' ? req.body.conversation_id : null;
      if (convId) {
        try {
          appendConversationMessage(
            convId,
            'assistant',
            `Order ${order.order_number} confirmed with ${order.restaurant_name} for ₹${order.total.toFixed(2)}. Estimated arrival in ~${order.eta_minutes} minutes.`,
            { order },
          );
        } catch {
          // Non-fatal
        }
      }
      res.status(201).json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: { orders: listOrders(req.user!) } });
  });

  app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ success: true, data: getOrder(req.user!, String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders/:id/events', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ success: true, data: { events: getOrderEvents(req.user!, String(req.params.id)) } });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders/:id/stream', requireAuth, (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const order = getOrder(req.user!, String(req.params.id));
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();
      res.write(`data: ${JSON.stringify({ type: 'order', order })}\n\n`);

      const handler = (updatedOrder: unknown) => {
        res.write(`data: ${JSON.stringify({ type: 'order', order: updatedOrder })}\n\n`);
      };
      const eventKey = `order:${order.id}`;
      orderEventsBus.on(eventKey, handler);

      const keepAlive = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 15_000);

      req.on('close', () => {
        clearInterval(keepAlive);
        orderEventsBus.off(eventKey, handler);
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = CancelOrderSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, 'Invalid cancel request.', 400);
      }
      const order = cancelOrder(req.user!, String(req.params.id), parsed.data.reason);
      res.json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // CONVERSATIONS & GENIE STREAMING CHAT
  // =========================================================================
  app.get('/api/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: { conversations: listConversations(req.user!) } });
  });

  app.post('/api/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title : 'New chat';
    res.status(201).json({ success: true, data: createConversation(req.user!, title) });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ success: true, data: getConversationMessages(req.user!, String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/conversations/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ success: true, data: deleteConversation(req.user!, String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    let conversationId = typeof req.body?.conversation_id === 'string' ? req.body.conversation_id.trim() : '';

    if (!message) {
      return next(new AppError(ERROR_CODES.INVALID_INPUT, 'Message cannot be empty.', 400));
    }
    if (message.length > 2000) {
      return next(new AppError(ERROR_CODES.INVALID_INPUT, 'Message is too long (max 2000 characters).', 400));
    }

    if (!conversationId) {
      conversationId = createConversation(req.user!, message.slice(0, 56)).id;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    sendEvent('session', { conversation_id: conversationId });

    try {
      const result = await runGenieTurn({
        user: req.user!,
        conversationId,
        userMessage: message,
        callbacks: {
          onTrace: (step) => sendEvent('trace', step),
          onDishes: (dishes) => sendEvent('dishes', dishes),
          onCart: (cart) => sendEvent('cart', cart),
          onPreview: (preview) => sendEvent('preview', preview),
          onOrder: (order) => sendEvent('order', order),
          onDelta: (text) => sendEvent('delta', { text }),
        },
      });
      sendEvent('done', {
        conversation_id: conversationId,
        text: result.text,
        cart: result.cart,
      });
      res.end();
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError(ERROR_CODES.AI_PROVIDER_ERROR, err instanceof Error ? err.message : 'Genie encountered an error.', 500, true);
      sendEvent('error', {
        code: appErr.code,
        message: appErr.message,
        retryable: appErr.retryable,
      });
      res.end();
    }
  });

  // =========================================================================
  // AUTHENTICATED REMOTE MCP SERVER (Streamable HTTP)
  // =========================================================================
  app.all('/mcp', (req, res) => {
    void handleMcpRequest(req, res);
  });

  // Centralized error envelope handler for API routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const appErr =
      err instanceof AppError
        ? err
        : new AppError(
            ERROR_CODES.INTERNAL_SERVER_ERROR,
            err instanceof Error ? err.message : 'Unexpected server error.',
            500,
            false,
          );
    if (appErr.statusCode >= 500) {
      logEvent('error', 'api_error', { code: appErr.code, message: appErr.message });
    }
    res.status(appErr.statusCode).json({
      success: false,
      error: {
        code: appErr.code,
        message: appErr.message,
        retryable: appErr.retryable,
      },
    });
  });

  // Frontend Vite dev middleware or static dist bundle
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    logEvent('info', 'twiggy_server_started', {
      port: PORT,
      mode: isProd ? 'production' : 'development',
      mcp_endpoint: `/mcp`,
    });
  });
}

bootstrap().catch((err) => {
  logEvent('error', 'bootstrap_failed', { message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
