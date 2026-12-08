import { Router } from "express";
import { rateLimit } from "../middlewares/rateLimit.js";
import { findPublicCertificate } from "../admin/certificates.js";

export const certificatesRouter = Router();

// La página pública de un certificado, sin login: solo lo que sale impreso y si está revocado
// (nunca el DNI, el email, quién lo dio ni el motivo). El límite frena a quien pruebe códigos al azar
certificatesRouter.get("/certificates/:code", rateLimit(60), async (req, res) => {
  res.set("X-Robots-Tag", "noindex");
  res.json({ certificate: await findPublicCertificate(String(req.params.code)) });
});
