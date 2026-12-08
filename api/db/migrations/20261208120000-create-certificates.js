"use strict";

// Certificados con URL pública (diseño aprobado el 8 de diciembre de 2026, vista previa docs/diseno/certificado.html).
// Los da el staff después de un examen por Discord o Meet, de cualquier curso (también los sincrónicos):
// por eso el curso es texto y no una clave foránea a products.
// - code: el ID de la credencial y lo que va en la URL (WS-7KQ4-M9PX). Nunca cambia, ni al corregir.
// - dni y email: opcionales y solo para el staff. La API pública no los devuelve nunca.
// - Revocar no borra: llena revoked_at y revoke_reason (las dos o ninguna).
// Es protegida (dvh y el trigger de integridad): un certificado es justo lo que alguien querría inventar a mano.
// Permisos nuevos: certificates:issue (docente y admin: dar y corregir los propios) y
// certificates:manage (admin: ver, corregir, revocar y reactivar todos).

const ZERO = "0".repeat(64);
const PERMISSIONS = ["certificates:issue", "certificates:manage"];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        "certificates",
        {
          id: { type: Sequelize.UUID, primaryKey: true, allowNull: false },
          code: { type: Sequelize.STRING(16), allowNull: false, unique: true },
          student_name: { type: Sequelize.STRING(120), allowNull: false },
          dni: { type: Sequelize.STRING(8), allowNull: true },
          email: { type: Sequelize.STRING(254), allowNull: true },
          course_name: { type: Sequelize.STRING(120), allowNull: false },
          hours: { type: Sequelize.SMALLINT, allowNull: false },
          issued_on: { type: Sequelize.DATEONLY, allowNull: false },
          issued_by: { type: Sequelize.UUID, allowNull: true, references: { model: "users", key: "id" }, onDelete: "SET NULL" },
          revoked_at: { type: Sequelize.DATE, allowNull: true },
          revoke_reason: { type: Sequelize.TEXT, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false },
          updated_at: { type: Sequelize.DATE, allowNull: false },
          dvh: { type: Sequelize.CHAR(64), allowNull: true },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE certificates
           ADD CONSTRAINT certificates_code_format CHECK (code ~ '^WS-[A-Z2-9]{4}-[A-Z2-9]{4}$'),
           ADD CONSTRAINT certificates_name_not_blank CHECK (btrim(student_name) <> ''),
           ADD CONSTRAINT certificates_course_not_blank CHECK (btrim(course_name) <> ''),
           ADD CONSTRAINT certificates_dni_digits CHECK (dni ~ '^[0-9]{7,8}$'),
           ADD CONSTRAINT certificates_hours_range CHECK (hours BETWEEN 1 AND 1000),
           ADD CONSTRAINT certificates_revoked_with_reason CHECK ((revoked_at IS NULL) = (revoke_reason IS NULL))`,
        { transaction }
      );
      await queryInterface.addIndex("certificates", ["issued_by"], { transaction });
      await queryInterface.bulkInsert("integrity", [{ table_name: "certificates", dvv: ZERO }], { transaction });
      await queryInterface.sequelize.query(
        `CREATE TRIGGER certificates_integrity AFTER INSERT OR UPDATE OR DELETE ON certificates
           FOR EACH ROW EXECUTE FUNCTION integrity_track();`,
        { transaction }
      );

      await queryInterface.bulkInsert(
        "permissions",
        [
          { key: "certificates:issue", description: "Dar certificados y corregir o revocar los propios" },
          { key: "certificates:manage", description: "Ver, corregir, revocar y reactivar todos los certificados" },
        ],
        { transaction }
      );
      await queryInterface.bulkInsert(
        "role_permissions",
        [
          { role_id: 2, permission_key: "certificates:issue" },
          { role_id: 3, permission_key: "certificates:issue" },
          { role_id: 3, permission_key: "certificates:manage" },
        ],
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // role_permissions es protegida: si ya estaban selladas, después de deshacer hay que volver a sellar
      // (npm run seal-integrity), porque el DVV las sigue contando
      await queryInterface.sequelize.query(
        "DELETE FROM role_permissions WHERE permission_key IN (:keys)",
        { replacements: { keys: PERMISSIONS }, transaction }
      );
      await queryInterface.sequelize.query("DELETE FROM permissions WHERE key IN (:keys)", {
        replacements: { keys: PERMISSIONS },
        transaction,
      });
      await queryInterface.bulkDelete("integrity_pending", { table_name: "certificates" }, { transaction });
      await queryInterface.bulkDelete("integrity", { table_name: "certificates" }, { transaction });
      await queryInterface.dropTable("certificates", { transaction }); // se lleva su trigger, índice y restricciones
    });
  },
};
