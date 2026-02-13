import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { AuthenticationError, AuthorizationError } from '@/utils/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: string;
      username: string;
      role: string;
    };
  }
}

export async function registerAuth(fastify: FastifyInstance) {
  // Hook to verify JWT on protected routes
  fastify.decorate('authenticate', async function (request: FastifyRequest, reply: FastifyReply) {
    try {
      await request.jwtVerify();
    } catch (err) {
      throw new AuthenticationError('Invalid or missing authentication token');
    }
  });
}

export function requireAuth() {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      throw new AuthenticationError('Invalid or missing authentication token');
    }
  };
}

export function requireRole(...allowedRoles: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      throw new AuthenticationError('Invalid or missing authentication token');
    }

    const user = request.user as any;
    if (!user || !allowedRoles.includes(user.role)) {
      throw new AuthorizationError(`This action requires one of these roles: ${allowedRoles.join(', ')}`);
    }
  };
}

export function getUserFromRequest(request: FastifyRequest) {
  const user = (request.user as any) || {};
  return {
    id: user.id || 'anonymous',
    username: user.username || 'anonymous',
    role: user.role || 'viewer',
  };
}
