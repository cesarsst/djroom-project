import { Router } from "express";
import { AccountController } from "../controllers/AccountController";
import { authMiddleware } from "../middleware/AuthMiddleware";

/**
 * Cria e configura o router de autenticação
 */
export function createAccountRouter(
  accountController: AccountController
): Router {
  const router = Router();

  // Rotas públicas (sem autenticação)
  router.post("/register", accountController.register);
  router.post("/login", accountController.login);

  // Rotas protegidas (requerem autenticação)
  router.get("/me", authMiddleware, accountController.getProfile);
  router.put("/profile", authMiddleware, accountController.updateProfile);
  router.post(
    "/change-password",
    authMiddleware,
    accountController.changePassword
  );

  return router;
}
