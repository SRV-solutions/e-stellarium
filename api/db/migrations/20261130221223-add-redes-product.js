"use strict";

// El curso «Redes, Linux y AWS» de la web (clave redes), igual que los de seed-products.
const PRODUCT = {
  key: "redes",
  name: "Redes, Linux y AWS",
  drive_url: "https://drive.google.com/drive/folders/12Iye_viv4sZy9SEKLj-fUENRW1h7-UNa",
};

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.bulkInsert("products", [PRODUCT]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("products", { key: PRODUCT.key });
  },
};
