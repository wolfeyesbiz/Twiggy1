import type { Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { extractBearerToken, resolveUserFromToken } from './auth.ts';
import {
  addToCart,
  auditToolCall,
  cancelOrder,
  getCart,
  getMenu,
  getOrder,
  placeOrder,
  previewOrder,
  searchRestaurantsAndDishes,
} from './commerce.ts';
import { retrieveSemanticDishBoosts } from './rag.ts';
import { AppError, ERROR_CODES, SUPPORTED_DIETS, type UserProfile } from './types.ts';

function formatToolSuccess(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify({ success: true, data }, null, 2) }],
    structuredContent: { success: true, data: JSON.parse(JSON.stringify(data)) },
  };
}

function formatToolError(err: unknown) {
  const appErr =
    err instanceof AppError
      ? err
      : new AppError(
          ERROR_CODES.INTERNAL_SERVER_ERROR,
          err instanceof Error ? err.message : 'Unexpected tool error.',
          500,
          false,
        );
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            success: false,
            error: {
              code: appErr.code,
              message: appErr.message,
              retryable: appErr.retryable,
            },
          },
          null,
          2,
        ),
      },
    ],
  };
}

export function createTwiggyMcpServer(user: UserProfile): McpServer {
  const server = new McpServer({
    name: 'twiggy-commerce-mcp',
    version: '1.0.0',
  });

  // TOOL 1: search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      description:
        'Find open restaurants and suitable dishes matching dietary, allergen, budget, spice, rating, and ETA requirements. Enforces authenticated user dietary and allergen restrictions deterministically.',
      outputSchema: { success: z.boolean(), data: z.looseObject({ results: z.array(z.looseObject({})) }) },
      inputSchema: {
        city: z.string().optional().describe('City name (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai)'),
        cuisine: z.string().optional().describe('Cuisine type (e.g., South Indian, North Indian, Biryani, Chinese, Desserts, Street Food, Healthy, Seafood)'),
        diet: z.enum(SUPPORTED_DIETS).optional().describe('Optional stricter diet filter (veg, jain, eggetarian, nonveg)'),
        max_price: z.number().positive().optional().describe('Maximum dish price in INR rupees'),
        minimum_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating'),
        max_eta_minutes: z.number().int().positive().optional().describe('Maximum delivery ETA in minutes'),
        spice_level: z.union([z.number().int().min(0).max(5), z.enum(['mild', 'medium', 'spicy'])]).optional(),
        excluded_allergens: z.array(z.string()).optional().describe('Additional allergens to exclude'),
        search_query: z.string().optional().describe('Natural-language food query'),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        // Combine user's profile diet with any stricter requested diet
        const dietRank: Record<string, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
        const effectiveDiet =
          args.diet && dietRank[args.diet] > dietRank[user.diet] ? args.diet : user.diet;
        const rag = args.search_query
          ? await retrieveSemanticDishBoosts(args.search_query)
          : undefined;
        const data = searchRestaurantsAndDishes(
          user,
          {
            ...args,
            diet: effectiveDiet,
            city: args.city ?? user.city,
          },
          rag?.boosts,
        );
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'search_restaurants', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess({ ...data, retrieval_method: rag?.method ?? 'sql' });
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'search_restaurants', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 2: get_menu
  server.registerTool(
    'get_menu',
    {
      description: 'Retrieve a restaurant menu with safety indicators for the authenticated user.',
      outputSchema: { success: z.boolean(), data: z.looseObject({}) },
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Restaurant ID (e.g., R001)'),
        category: z.string().optional().describe('Optional dish category filter'),
        max_price: z.number().positive().optional().describe('Optional max price in INR'),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const data = getMenu(args.restaurant_id, user, {
          category: args.category,
          max_price: args.max_price,
        });
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'get_menu', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(data);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'get_menu', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 3: add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      description:
        'Add a dish to the authenticated user cart after verifying availability, open status, dietary rules, allergen restrictions, and restaurant consistency.',
      outputSchema: { success: z.boolean(), data: z.looseObject({ items: z.array(z.looseObject({})), total: z.number() }) },
      inputSchema: {
        dish_id: z.string().min(1).describe('Dish ID (e.g., D0001)'),
        quantity: z.number().int().min(1).max(50).default(1),
        special_instructions: z.string().max(240).optional(),
        replace_cart: z.boolean().optional().describe('Set true to replace items from a different restaurant'),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const cart = addToCart(user, args);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'add_to_cart', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(cart);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'add_to_cart', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 4: view_cart
  server.registerTool(
    'view_cart',
    {
      description: 'View the authenticated user cart with live totals, delivery fee, ETA, and validation warnings.',
      outputSchema: { success: z.boolean(), data: z.looseObject({ items: z.array(z.looseObject({})), total: z.number() }) },
      inputSchema: {},
    },
    async () => {
      const t0 = Date.now();
      try {
        const cart = getCart(user);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'view_cart', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(cart);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'view_cart', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 5: preview_order
  server.registerTool(
    'preview_order',
    {
      description:
        'Generate a cryptographically random, single-use, expiring confirmation_id for the authenticated user cart. Does NOT place the order.',
      outputSchema: {
        success: z.boolean(),
        data: z.looseObject({
          confirmation_id: z.string(),
          total: z.number(),
          requires_high_value_confirmation: z.boolean(),
        }),
      },
      inputSchema: {
        delivery_address: z.string().max(240).optional(),
        special_instructions: z.string().max(240).optional(),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const preview = previewOrder(user, args);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'preview_order', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(preview);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'preview_order', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 6: place_order
  server.registerTool(
    'place_order',
    {
      description:
        'Place a confirmed order atomically using a valid single-use confirmation_id from preview_order. Revalidates open status, diet, allergens, prices, and high-value confirmation (> ₹2,000).',
      outputSchema: { success: z.boolean(), data: z.looseObject({ order_number: z.string(), status: z.string(), total: z.number() }) },
      inputSchema: {
        confirmation_id: z.string().min(8).describe('Confirmation ID returned by preview_order'),
        high_value_confirmed: z.boolean().optional().describe('Explicit secondary approval required if total exceeds ₹2,000'),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const order = placeOrder(user, args);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'place_order', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(order);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'place_order', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 7: track_order
  server.registerTool(
    'track_order',
    {
      description: 'Track an existing order belonging to the authenticated user.',
      outputSchema: { success: z.boolean(), data: z.looseObject({ order_id: z.string(), status: z.string() }) },
      inputSchema: {
        order_id: z.string().min(1).describe('Order UUID or order number (TWG-XXXXXX)'),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const order = getOrder(user, args.order_id);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'track_order', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess({
          order_id: order.id,
          order_number: order.order_number,
          status: order.status,
          estimated_delivery: order.estimated_delivery,
          eta_minutes: order.eta_minutes,
          latest_event: order.events[order.events.length - 1] ?? null,
          events: order.events,
          restaurant_name: order.restaurant_name,
          total: order.total,
        });
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'track_order', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  // TOOL 8: cancel_order
  server.registerTool(
    'cancel_order',
    {
      description: 'Cancel an order belonging to the authenticated user if cancellation is still permitted.',
      outputSchema: { success: z.boolean(), data: z.looseObject({ order_number: z.string(), status: z.string(), total: z.number() }) },
      inputSchema: {
        order_id: z.string().min(1).describe('Order UUID or order number'),
        reason: z.string().max(240).optional(),
      },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const order = cancelOrder(user, args.order_id, args.reason);
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'cancel_order', success: true, latencyMs: Date.now() - t0 });
        return formatToolSuccess(order);
      } catch (err) {
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_SERVER_ERROR;
        auditToolCall({ userId: user.id, source: 'mcp', toolName: 'cancel_order', success: false, errorCode: code, latencyMs: Date.now() - t0 });
        return formatToolError(err);
      }
    },
  );

  return server;
}

export async function handleMcpRequest(req: Request, res: Response) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'MCP requests require Authorization: Bearer <token>. Obtain one via POST /api/eval/token or sign in.',
        retryable: false,
      },
    });
  }
  const user = resolveUserFromToken(token);
  if (!user) {
    return res.status(401).json({
      success: false,
      error: {
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid or expired bearer token.',
        retryable: false,
      },
    });
  }

  // Stateless per-request Streamable HTTP transport bound strictly to authenticated user
  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: {
          code: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: err instanceof Error ? err.message : 'MCP transport failure.',
          retryable: true,
        },
      });
    }
  }
}
