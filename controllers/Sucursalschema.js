const mongoose = require('mongoose');

// ✅ 1. DEFINIR EL ESQUEMA

const SucursalSchema = new mongoose.Schema({
    id_sucursal:        { type: String, required: true },
    nombre_sucursal:    { type: String, uppercase: true },
    direccion_sucursal: { type: String, uppercase: true },
    telefono_sucursal:  { type: String },
    email_sucursal:     { type: String },
    ruc_nit_sucursal:   { type: String },
    contacto:           { type: String },
    es_principal:       { type: Boolean, default: false }
}, { _id: false });

module.exports = SucursalSchema;