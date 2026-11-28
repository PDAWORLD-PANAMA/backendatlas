const mongoose = require('mongoose');

// ✅ 1. DEFINIR EL ESQUEMA
const SucursalSchema = new mongoose.Schema({
    id_sucursal: { type: String, required: true },
    nombre_sucursal: { type: String, uppercase: true },
    direccion: { type: String, uppercase: true },
    telefono: { type: String },
    email: { type: String },
    rucNit: { type: String },
    contacto: { type: String },
    esPrincipal: { type: Boolean, default: false }
}, { _id: false }); // _id: false evita que Mongoose genere un _id inútil para cada sucursal

// ✅ 2. EXPORTAR EL SCHEMA (NO EL MODEL)
module.exports = SucursalSchema;