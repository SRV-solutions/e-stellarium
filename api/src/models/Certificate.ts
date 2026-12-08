import {
  DataTypes,
  Model,
  type CreationOptional,
  type InferAttributes,
  type InferCreationAttributes,
} from "sequelize";
import { sequelize } from "../db.js";

// Un certificado dado por el staff después de un examen. Se ve sin login en /certificado/:code.
// El DNI y el email son solo para el staff: nunca salen por la API pública (publicCertificate).
// Tabla protegida (dvh): toda escritura va dentro de sequelize.transaction(async (t) => ...).
export class Certificate extends Model<InferAttributes<Certificate>, InferCreationAttributes<Certificate>> {
  declare id: CreationOptional<string>;
  declare code: string;
  declare studentName: string;
  declare dni: string | null; // solo números: 38452117
  declare email: string | null;
  declare courseName: string;
  declare hours: number;
  declare issuedOn: string; // día de Argentina, AAAA-MM-DD
  declare issuedBy: string | null;
  declare revokedAt: Date | null;
  declare revokeReason: string | null;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Certificate.init(
  {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    code: { type: DataTypes.STRING(16), allowNull: false, unique: true },
    studentName: { type: DataTypes.STRING(120), allowNull: false },
    dni: { type: DataTypes.STRING(8), allowNull: true },
    email: { type: DataTypes.STRING(254), allowNull: true },
    courseName: { type: DataTypes.STRING(120), allowNull: false },
    hours: { type: DataTypes.SMALLINT, allowNull: false },
    issuedOn: { type: DataTypes.DATEONLY, allowNull: false },
    issuedBy: { type: DataTypes.UUID, allowNull: true },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
    revokeReason: { type: DataTypes.TEXT, allowNull: true },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: "certificates", underscored: true }
);
