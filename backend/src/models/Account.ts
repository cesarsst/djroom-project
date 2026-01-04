import { ObjectId } from "mongodb";

/**
 * Account - Modelo de conta de usuário
 *
 * Representa uma conta no sistema com autenticação
 */
export interface Account {
  _id?: ObjectId;
  username: string;
  email: string;
  password: string; // Hash do password (bcrypt)
  createdAt: Date;
  updatedAt: Date;
  lastLogin?: Date;
  isActive: boolean;
  role: "user" | "admin";
}

/**
 * DTO para criação de conta (sem campos sensíveis)
 */
export interface CreateAccountDTO {
  username: string;
  email: string;
  password: string;
}

/**
 * DTO para login
 */
export interface LoginDTO {
  email: string;
  password: string;
}

/**
 * DTO de resposta pública (sem password)
 */
export interface AccountPublicDTO {
  _id: string;
  username: string;
  email: string;
  createdAt: Date;
  lastLogin?: Date;
  isActive: boolean;
  role: "user" | "admin";
}

/**
 * Payload do JWT token
 */
export interface JWTPayload {
  userId: string;
  email: string;
  username: string;
  role: "user" | "admin";
  iat?: number;
  exp?: number;
}
