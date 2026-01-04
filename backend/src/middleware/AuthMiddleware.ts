import { Request, Response, NextFunction } from "express";
import * as jwt from "jsonwebtoken";
import { JWTPayload } from "../models/Account";

/**
 * AuthMiddleware - Middleware de autenticação JWT
 *
 * Valida o token JWT e adiciona informações do usuário ao request
 */

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      userEmail?: string;
      username?: string;
      userRole?: "user" | "admin";
    }
  }
}

/**
 * Middleware que valida token JWT
 */
export const authMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    // Obtém token do header Authorization
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      res.status(401).json({
        error: "Unauthorized",
        message: "No authorization token provided",
      });
      return;
    }

    // Formato esperado: "Bearer <token>"
    const parts = authHeader.split(" ");

    if (parts.length !== 2 || parts[0] !== "Bearer") {
      res.status(401).json({
        error: "Invalid token format",
        message: "Authorization header must be in format: Bearer <token>",
      });
      return;
    }

    const token = parts[1];
    const jwtSecret =
      process.env.JWT_SECRET || "your-secret-key-change-in-production";

    // Verifica e decodifica o token
    const decoded = jwt.verify(token, jwtSecret) as JWTPayload;

    // Adiciona informações do usuário ao request
    req.userId = decoded.userId;
    req.userEmail = decoded.email;
    req.username = decoded.username;
    req.userRole = decoded.role;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        error: "Token expired",
        message: "Your session has expired. Please login again.",
      });
      return;
    }

    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        error: "Invalid token",
        message: "The provided token is invalid",
      });
      return;
    }

    console.error("[AuthMiddleware] Authentication error:", error);
    res.status(500).json({
      error: "Internal server error",
      message: "Failed to authenticate token",
    });
  }
};

/**
 * Middleware que verifica se usuário é admin
 */
export const adminMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.userRole !== "admin") {
    res.status(403).json({
      error: "Forbidden",
      message: "Admin access required",
    });
    return;
  }

  next();
};
