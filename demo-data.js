// Datos de ejemplo (clientes ficticios) para el modo demo. Mismo formato que devuelve Apps Script.
window.DEMO = (function () {
  const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
  const P = (idDetalle, producto, descripcion, cantidad, categoria) => ({ idDetalle, producto, descripcion, cantidad, categoria });
  const O = (id, cliente, entrega, estado, productos) => ({ id, cliente, vendedor: 'Vendedor demo', fechaVenta: iso(-6), fechaEntrega: entrega == null ? '' : iso(entrega), estado, comentarios: '', productos });

  return {
    salas: {
      nombre: 'Salas',
      categorias: [
        { nombre: 'Accesorios', puntos: 0.2, maxDia: 0, claves: 'cojin|bastidor|almohada|forro' },
        { nombre: 'Refacción', puntos: 2, maxDia: 3, claves: 'refaccion|garantia|reparacion' },
        { nombre: 'Sala Pequeña', puntos: 1, maxDia: 6, claves: 'silla|puff|poltrona|mecedora' },
        { nombre: 'Sala Mediana', puntos: 1.5, maxDia: 4, claves: 'sofa|mini|sencilla' },
        { nombre: 'Sala Grande', puntos: 2, maxDia: 3, claves: 'sala|especial|modulo|reclin' },
      ],
      capacidad: { operarios: 1, meta: 6, diaria: 6, responsable: 'Jefe de salas (demo)' },
      pedidos: [
        O('4101', 'Cliente Demo A', 2, 'Se envio la  orden de produccion', [
          P('d-s1', 'Sala Londres', 'Sofá reclinable KRON GRIS 1.60 + 2 sillas huevo, pata madera', 1, 'Sala Grande'),
          P('d-s2', 'Cojines', '3 cojines decorativos kron camel', 3, 'Accesorios'),
        ]),
        O('4102', 'Cliente Demo B', 4, 'En proceso', [
          P('d-s3', 'Sala Kioto', 'Colchoneta Alba Gris, sillas mismo diseño, puff alba negro', 1, 'Sala Grande'),
        ]),
        O('4103', 'Cliente Demo C', 6, '', [
          P('d-s4', 'Sofa Capri', 'Fijos pata madera, Boreal capuchino, 4 cojines Ibiza arena', 2, 'Sala Mediana'),
        ]),
        O('4104', 'Cliente Demo D', -1, 'Producido( No entregado)', [
          P('d-s5', 'Refaccion sillas', '2 sillas tapizadas TikTok marfil', 2, 'Refacción'),
          P('d-s6', 'Puff 40x40 Fijo', 'Arrecife coral', 1, 'Sala Pequeña'),
        ]),
        O('4105', 'Cliente Demo E', 9, '', [
          P('d-s7', 'Sala Española Sencilla', 'Arrecife marfil', 1, 'Sala Mediana'),
          P('d-s8', 'Silla Londres', 'Mecedora arrecife coral', 1, 'Sala Pequeña'),
          P('d-s13', 'Bastidor', 'Cambio de tela Boreal capuchino', 2, 'Accesorios'),
        ]),
        O('4106', 'Cliente Demo F', null, '', [
          P('d-s9', 'Sala especial 5 módulos', 'Seccional en L, tela Niro carbón', 1, 'Sala Grande'),
        ]),
        O('4108', 'Cliente Demo Entregado', 1, 'Entregado', [P('d-s11', 'Sala Paris', 'No debe aparecer', 1, 'Sala Grande')]),
        O('4109', 'Cliente Demo Entregado 2', 1, 'Producido( No entregado) , Entregado', [P('d-s12', 'Sala Milan', 'No debe aparecer', 1, 'Sala Grande')]),
        O('4107', 'Cliente Demo G', 12, '', [
          P('d-s10', 'Sala nueva', 'Diseño según foto de referencia', 1, ''),
        ]),
      ],
    },
    colchones: {
      nombre: 'Colchones',
      categorias: [
        { nombre: 'Supermax', puntos: 6, maxDia: 8 }, { nombre: 'Americano', puntos: 7, maxDia: 7 },
        { nombre: 'Prestige', puntos: 6, maxDia: 8 }, { nombre: 'Especiales', puntos: 6, maxDia: 8 },
        { nombre: 'Sencillos dos vueltas', puntos: 1, maxDia: 50 }, { nombre: 'Medianos cuatro vueltas', puntos: 4, maxDia: 13 },
      ],
      capacidad: { operarios: 1, meta: 50, diaria: 50, responsable: '' },
      pedidos: [
        O('5201', 'Cliente Demo H', 3, 'En proceso', [P('d-c1', 'Colchón Gold Rest 140x190', 'Doble pillow', 2, 'Especiales'), P('d-c2', 'Topper 140x190', '', 2, 'Sencillos dos vueltas')]),
        O('5202', 'Cliente Demo I', 5, '', [P('d-c3', 'Colchon supermax 120x190', '', 4, 'Supermax')]),
        O('5203', 'Cliente Demo J', 7, 'Producido(No esta entregado)', [P('d-c4', 'Colchón Semi-ortopédico-Resortado 140x190 25cm', '', 6, 'Medianos cuatro vueltas')]),
        O('5204', 'Cliente Demo K', 8, '', [P('d-c5', 'COLCHON AMERICANO 140X190', '', 3, 'Americano'), P('d-c6', 'Colchoneta 100x190 15cm', '', 10, 'Sencillos dos vueltas')]),
      ],
    },
    basecamas: {
      nombre: 'Base camas',
      categorias: [
        { nombre: 'Accesorios', puntos: 0.2, maxDia: 0 }, { nombre: 'Basecama Nube', puntos: 5, maxDia: 2 }, { nombre: 'Basecama Nido', puntos: 2.5, maxDia: 4 },
        { nombre: 'Basecama Cajón', puntos: 3.5, maxDia: 3 }, { nombre: 'Cabecero Especial', puntos: 10, maxDia: 1 },
        { nombre: 'Cabeceros Piezas', puntos: 5, maxDia: 2 }, { nombre: 'Cabeceros Deko', puntos: 1.5, maxDia: 7 },
        { nombre: 'Basecamas Deko', puntos: 1, maxDia: 10 },
      ],
      capacidad: { operarios: 1, meta: 10, diaria: 10, responsable: '' },
      pedidos: [
        O('6301', 'Cliente Demo L', 2, 'Se envio la  orden de produccion', [P('d-b1', 'CAMA NUBE', '160x190 con platinas plateadas, arrecife jade', 1, 'Basecama Nube')]),
        O('6302', 'Cliente Demo M', 4, '', [P('d-b2', 'COMBO 1.40', 'Ribeteado arrecife arena', 1, 'Basecamas Deko'), P('d-b3', 'Cabecero bananeado, abanico, capitoneado 1.4', '', 1, 'Cabeceros Piezas')]),
        O('6303', 'Cliente Demo N', 6, '', [P('d-b4', 'Base cama con cajones', '120x190', 1, 'Basecama Cajón'), P('d-b5', 'CAMA NIDO', '', 2, 'Basecama Nido')]),
      ],
    },
    espumas: {
      nombre: 'Espumas',
      categorias: [
        { nombre: 'Bloques', puntos: 5, maxDia: 10 }, { nombre: 'Láminas', puntos: 0.1, maxDia: 500 },
        { nombre: 'Retal', puntos: 0.01, maxDia: 0 }, { nombre: 'Espuma para producto', puntos: 1, maxDia: 50 },
      ],
      capacidad: { operarios: 1, meta: 50, diaria: 50, responsable: '' },
      pedidos: [
        O('7401', 'Cliente Demo P', 2, '', [P('d-e1', 'Lámina D15 100x200x1,8', 'Blanca', 120, 'Láminas'), P('d-e2', 'Lámina D23 140x190x4', 'Gris', 30, 'Láminas')]),
        O('7402', 'Cliente Demo Q (interno salas)', 3, 'En proceso', [P('d-e3', 'Bloque D23 140x190', 'Para Salas · morado', 2, 'Bloques')]),
        O('7403', 'Cliente Demo R', 5, '', [P('d-e4', 'Espuma para sala Kioto', 'Juego completo de espumas', 1, 'Espuma para producto'), P('d-e5', 'Retal de espuma KG', '', 50, 'Retal')]),
      ],
    },
  };
})();

// Remisiones de ejemplo (mismo formato que "Repositorio remisiones": el N° de pedido va en idremisiones).
window.DEMO_REMISIONES = (function () {
  const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
  return [
    { id: '4101', fecha: iso(0), foto: 'x.jpg', comentarios: 'Entrega a satisfacción', linea: 'Salas', cliente: 'Cliente Demo A' },
    { id: '5201 , 6301', fecha: iso(0), foto: 'x.jpg', comentarios: 'Cargue consolidado', linea: 'Colchonera , Base camas', cliente: 'Cliente Demo H' },
    { id: 'a1b2c3d4', fecha: iso(0), foto: 'x.jpg', comentarios: 'Entrega parcial OP #5202', linea: 'Colchonera', cliente: 'Cliente Demo I' },
    { id: 'e5f6a7b8', fecha: iso(-1), foto: '', comentarios: 'Retal de espumera, sin código', linea: 'Espumera', cliente: 'Cliente Demo X' },
    { id: '7401', fecha: iso(0), foto: 'x.jpg', comentarios: 'Entrega de láminas', linea: 'Espumera', cliente: 'Cliente Demo P' },
    { id: '9c8d7e6f', fecha: iso(-2), foto: 'x.jpg', comentarios: 'Pedido de última hora sin código de programación', linea: 'Colchonera', cliente: 'Cliente Demo Y' },
  ];
})();

// Clientes de ejemplo (como la hoja "Clientes") y valores/forma de pago ficticios para la remisión.
window.DEMO_CLIENTES = [
  { nombre: 'Cliente Demo A', cedula: '1.000.000.001', celular: '300 000 0001', direccion: 'Calle 1 # 2-03', ciudad: 'Bogotá' },
  { nombre: 'Cliente Demo B', cedula: '1.000.000.002', celular: '300 000 0002', direccion: 'Carrera 4 # 5-06', ciudad: 'Mosquera' },
  { nombre: 'Cliente Demo H', cedula: '900.000.008-1', celular: '300 000 0008', direccion: 'Avenida 7 # 8-09', ciudad: 'Chía' },
];
(function () {
  const pagos = ['Transferencia', 'Efectivo', 'Tarjeta', 'Crédito'];
  let i = 0;
  Object.keys(window.DEMO).forEach((area) => window.DEMO[area].pedidos.forEach((o) => {
    o.medioPago = pagos[i++ % pagos.length];
    o.productos.forEach((p, k) => { p.valor = (area === 'colchones' ? 650000 : 1200000) + k * 150000; });
  }));
})();
// Comentarios de ejemplo (en AppSheet: columna Comentarios / Comentarios u observaciones del pedido)
(function () {
  const c = { '4101': '10/12 tapizado listo, falta empaque', '4102': 'Cliente pidió cambio de tela a gris oscuro', '5201': 'Espera espuma del proveedor 11/12' };
  Object.keys(window.DEMO).forEach((area) => window.DEMO[area].pedidos.forEach((o) => { if (c[o.id]) o.comentarios = c[o.id]; }));
})();

// Materiales ya marcados en el demo (módulo En proceso)
window.DEMO_AVANCE = (function () {
  const m = {}, u = { tiene: true, usuario: 'Producción', actualizado: '2026-12-10 08:30' };
  [['salas', 'd-s1', ['Tela pedida', 'Tela cosida', 'Esqueleto']], ['salas', 'd-s2', ['Tela pedida']], ['salas', 'd-s3', ['Tela pedida', 'Esqueleto']],
    ['salas', 'd-s6', ['Tela pedida', 'Tela cosida']], ['colchones', 'd-c1', ['Tapas', 'Fuelles', 'Bandas']], ['colchones', 'd-c2', ['Tapas']],
    ['colchones', 'd-c3', ['Tapas', 'Fuelles']], ['basecamas', 'd-b1', ['Tela', 'Estructura']], ['basecamas', 'd-b2', ['Tela', 'Esqueleto', 'Estructura']]]
    .forEach(([a, d, ks]) => ks.forEach((k) => (m[a + '|' + d + '|' + k] = u)));
  return m;
})();
