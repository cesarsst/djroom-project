import { Request, Response } from "express";
import * as bcrypt from "bcrypt";
import * as jwt from "jsonwebtoken";
import { MongoService } from "../services/MongoService";
import {
  Account,
  CreateAccountDTO,
  LoginDTO,
  AccountPublicDTO,
  JWTPayload,
} from "../models/Account";
import { ObjectId } from "mongodb";

/**
 * AccountController - Gerenciamento de contas e autenticação
 *
 * Responsabilidades:
 * - Registro de novos usuários
 * - Login e geração de tokens JWT
 * - Validação de credenciais
 * - Gerenciamento de perfil de usuário
 */
export class AccountController {
  private mongoService: MongoService;
  private jwtSecret: string;
  private jwtExpiresIn: string;
  private readonly SALT_ROUNDS = 10;

  constructor(mongoService: MongoService) {
    this.mongoService = mongoService;
    this.jwtSecret =
      process.env.JWT_SECRET || "your-secret-key-change-in-production";
    this.jwtExpiresIn = process.env.JWT_EXPIRES_IN || "7d";

    if (this.jwtSecret === "your-secret-key-change-in-production") {
      console.warn(
        "[AccountController] ⚠️  WARNING: Using default JWT secret. Set JWT_SECRET environment variable in production!"
      );
    }
  }

  /**
   * Converte Account para DTO público (remove password)
   */
  private toPublicDTO(account: Account): AccountPublicDTO {
    return {
      _id: account._id!.toString(),
      username: account.username,
      email: account.email,
      createdAt: account.createdAt,
      lastLogin: account.lastLogin,
      isActive: account.isActive,
      role: account.role,
    };
  }

  /**
   * Gera um token JWT
   */
  private generateToken(account: Account): string {
    const payload: JWTPayload = {
      userId: account._id!.toString(),
      email: account.email,
      username: account.username,
      role: account.role,
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn,
    } as jwt.SignOptions);
  }

  /**
   * POST /api/auth/register
   * Registra um novo usuário
   */
  register = async (req: Request, res: Response): Promise<void> => {
    try {
      const { username, email, password }: CreateAccountDTO = req.body;

      // Validação básica
      if (!username || !email || !password) {
        res.status(400).json({
          error: "Missing required fields",
          message: "Username, email, and password are required",
        });
        return;
      }

      if (password.length < 6) {
        res.status(400).json({
          error: "Invalid password",
          message: "Password must be at least 6 characters long",
        });
        return;
      }

      // Validação de email básica
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        res.status(400).json({
          error: "Invalid email",
          message: "Please provide a valid email address",
        });
        return;
      }

      const accountsCollection =
        this.mongoService.getCollection<Account>("accounts");

      // Verifica se usuário já existe
      const existingAccount = await accountsCollection.findOne({
        $or: [{ email }, { username }],
      });

      if (existingAccount) {
        const field = existingAccount.email === email ? "Email" : "Username";
        res.status(409).json({
          error: "Account already exists",
          message: `${field} is already registered`,
        });
        return;
      }

      // Hash da senha
      const hashedPassword = await bcrypt.hash(password, this.SALT_ROUNDS);

      // Cria nova conta
      const newAccount: Account = {
        username,
        email: email.toLowerCase(),
        password: hashedPassword,
        createdAt: new Date(),
        updatedAt: new Date(),
        isActive: true,
        role: "user",
      };

      const result = await accountsCollection.insertOne(newAccount);
      newAccount._id = result.insertedId;

      // Gera token
      const token = this.generateToken(newAccount);

      console.log(
        `[AccountController] New account registered: ${username} (${email})`
      );

      res.status(201).json({
        message: "Account created successfully",
        account: this.toPublicDTO(newAccount),
        token,
      });
    } catch (error) {
      console.error("[AccountController] Registration error:", error);
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to create account",
      });
    }
  };

  /**
   * POST /api/auth/login
   * Realiza login e retorna token JWT
   */
  login = async (req: Request, res: Response): Promise<void> => {
    try {
      const { email, password }: LoginDTO = req.body;

      // Validação básica
      if (!email || !password) {
        res.status(400).json({
          error: "Missing credentials",
          message: "Email and password are required",
        });
        return;
      }

      const accountsCollection =
        this.mongoService.getCollection<Account>("accounts");

      // Busca conta por email
      const account = await accountsCollection.findOne({
        email: email.toLowerCase(),
      });

      if (!account) {
        res.status(401).json({
          error: "Invalid credentials",
          message: "Email or password is incorrect",
        });
        return;
      }

      // Verifica se conta está ativa
      if (!account.isActive) {
        res.status(403).json({
          error: "Account disabled",
          message: "Your account has been disabled. Please contact support.",
        });
        return;
      }

      // Verifica senha
      const isPasswordValid = await bcrypt.compare(password, account.password);

      if (!isPasswordValid) {
        res.status(401).json({
          error: "Invalid credentials",
          message: "Email or password is incorrect",
        });
        return;
      }

      // Atualiza último login
      await accountsCollection.updateOne(
        { _id: account._id },
        {
          $set: {
            lastLogin: new Date(),
            updatedAt: new Date(),
          },
        }
      );

      account.lastLogin = new Date();

      // Gera token
      const token = this.generateToken(account);

      console.log(
        `[AccountController] User logged in: ${account.username} (${account.email})`
      );

      res.json({
        message: "Login successful",
        account: this.toPublicDTO(account),
        token,
      });
    } catch (error) {
      console.error("[AccountController] Login error:", error);
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to login",
      });
    }
  };

  /**
   * GET /api/auth/me
   * Retorna informações do usuário autenticado
   */
  getProfile = async (req: Request, res: Response): Promise<void> => {
    try {
      // O middleware de autenticação adiciona userId ao req
      const userId = (req as any).userId;

      if (!userId) {
        res.status(401).json({
          error: "Unauthorized",
          message: "Authentication required",
        });
        return;
      }

      const accountsCollection =
        this.mongoService.getCollection<Account>("accounts");

      const account = await accountsCollection.findOne({
        _id: new ObjectId(userId),
      });

      if (!account) {
        res.status(404).json({
          error: "Account not found",
          message: "User account does not exist",
        });
        return;
      }

      res.json({
        account: this.toPublicDTO(account),
      });
    } catch (error) {
      console.error("[AccountController] Get profile error:", error);
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to get profile",
      });
    }
  };

  /**
   * PUT /api/auth/profile
   * Atualiza informações do perfil do usuário
   */
  updateProfile = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = (req as any).userId;

      if (!userId) {
        res.status(401).json({
          error: "Unauthorized",
          message: "Authentication required",
        });
        return;
      }

      const { username } = req.body;

      if (!username) {
        res.status(400).json({
          error: "Missing fields",
          message: "Username is required",
        });
        return;
      }

      const accountsCollection =
        this.mongoService.getCollection<Account>("accounts");

      // Verifica se username já existe (exceto para o próprio usuário)
      const existingAccount = await accountsCollection.findOne({
        username,
        _id: { $ne: new ObjectId(userId) },
      });

      if (existingAccount) {
        res.status(409).json({
          error: "Username taken",
          message: "Username is already in use",
        });
        return;
      }

      // Atualiza username
      const result = await accountsCollection.findOneAndUpdate(
        { _id: new ObjectId(userId) },
        {
          $set: {
            username,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" }
      );

      if (!result) {
        res.status(404).json({
          error: "Account not found",
          message: "User account does not exist",
        });
        return;
      }

      console.log(`[AccountController] Profile updated for user: ${userId}`);

      res.json({
        message: "Profile updated successfully",
        account: this.toPublicDTO(result),
      });
    } catch (error) {
      console.error("[AccountController] Update profile error:", error);
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update profile",
      });
    }
  };

  /**
   * POST /api/auth/change-password
   * Altera a senha do usuário
   */
  changePassword = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = (req as any).userId;

      if (!userId) {
        res.status(401).json({
          error: "Unauthorized",
          message: "Authentication required",
        });
        return;
      }

      const { currentPassword, newPassword } = req.body;

      if (!currentPassword || !newPassword) {
        res.status(400).json({
          error: "Missing fields",
          message: "Current password and new password are required",
        });
        return;
      }

      if (newPassword.length < 6) {
        res.status(400).json({
          error: "Invalid password",
          message: "New password must be at least 6 characters long",
        });
        return;
      }

      const accountsCollection =
        this.mongoService.getCollection<Account>("accounts");

      const account = await accountsCollection.findOne({
        _id: new ObjectId(userId),
      });

      if (!account) {
        res.status(404).json({
          error: "Account not found",
          message: "User account does not exist",
        });
        return;
      }

      // Verifica senha atual
      const isPasswordValid = await bcrypt.compare(
        currentPassword,
        account.password
      );

      if (!isPasswordValid) {
        res.status(401).json({
          error: "Invalid password",
          message: "Current password is incorrect",
        });
        return;
      }

      // Hash da nova senha
      const hashedPassword = await bcrypt.hash(newPassword, this.SALT_ROUNDS);

      // Atualiza senha
      await accountsCollection.updateOne(
        { _id: new ObjectId(userId) },
        {
          $set: {
            password: hashedPassword,
            updatedAt: new Date(),
          },
        }
      );

      console.log(`[AccountController] Password changed for user: ${userId}`);

      res.json({
        message: "Password changed successfully",
      });
    } catch (error) {
      console.error("[AccountController] Change password error:", error);
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to change password",
      });
    }
  };
}
