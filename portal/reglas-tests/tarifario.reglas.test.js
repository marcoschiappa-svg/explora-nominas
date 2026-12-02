/* =============================================================================
 * tarifario.reglas.test.js — v1.2.7 — el comercial genera derivadas
 * =============================================================================
 *
 * PROPÓSITO
 *   Prueba el bloque `match /rutas/{rutaId}` de `firestore.rules.produccion`
 *   contra el emulador de Firestore: el comercial crea y edita SUS derivadas
 *   (`tipo: 'referencia'`), no puede crear maestras ni tocar las de otro, y
 *   lee las maestras. El transportista no lee nada. Ver el bloque "v1.2.7" del
 *   archivo de reglas.
 *
 * ARQUITECTURA / DECISIONES
 *   Mismo patrón que `gps-y-viajes.reglas.test.js`: `node:test`, projectId
 *   `demo-explora-reglas`, datos sembrados con `withSecurityRulesDisabled`,
 *   base limpia en cada test.
 *
 * CÓMO SE CORRE (desde `portal`, requiere Java):
 *   firebase emulators:exec --only firestore --project demo-explora-reglas "npm run test:reglas"
 * ========================================================================== */

const { test, before, beforeEach, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment, assertSucceeds, assertFails,
} = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, updateDoc, collection } = require('firebase/firestore');

const PROYECTO = 'demo-explora-reglas';
const [HOST, PUERTO] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

let entorno;

const USUARIOS = {
  comercial: { estado: 'activo', roles: ['comercial'], organizacion_id: 'explora' },
  coord: { estado: 'activo', roles: ['coordinador'], organizacion_id: 'explora' },
  transp: { estado: 'activo', roles: ['transportista'], organizacion_id: 'orgX' },
};

const MAESTRA = {
  tipo: 'parametro', estado: 'activo', origen: 'A', destino: 'B', producto: 'P',
  clave_normalizada: 'a|b|p', km: 50, tarifa_vigente: 1000, creado_por_uid: 'admin',
};

/** Derivada con la forma que arma `armarRuta()`; `creado_por_uid` configurable. */
function derivada(uid, extra = {}) {
  return {
    tipo: 'referencia', estado: 'activo', origen: 'C', destino: 'D', producto: 'P',
    clave_normalizada: 'c|d|p', km: 80, tarifa_vigente: 1500,
    creado_por_uid: uid, ruta_maestra_id: 'maestra1', ...extra,
  };
}

const como = (uid) => entorno.authenticatedContext(uid).firestore();

before(async () => {
  entorno = await initializeTestEnvironment({
    projectId: PROYECTO,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules.produccion'), 'utf8'),
      host: HOST,
      port: Number(PUERTO),
    },
  });
});

beforeEach(async () => {
  await entorno.clearFirestore();
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, datos] of Object.entries(USUARIOS)) await setDoc(doc(db, 'usuarios', uid), datos);
    await setDoc(doc(db, 'rutas', 'maestra1'), MAESTRA);
    await setDoc(doc(db, 'rutas', 'derivadaComercial'), derivada('comercial'));
    await setDoc(doc(db, 'rutas', 'derivadaCoord'), derivada('coord', { clave_normalizada: 'e|f|p' }));
  });
});

after(async () => {
  if (entorno) await entorno.cleanup();
});

/* -----------------------------------------------------------------------------
 * Comercial
 * -------------------------------------------------------------------------- */

test('1. el comercial crea una derivada a su nombre', async () => {
  await assertSucceeds(setDoc(doc(como('comercial'), 'rutas', 'nueva'), derivada('comercial', { clave_normalizada: 'g|h|p' })));
});

test('2. el comercial no crea una derivada firmada por otro', async () => {
  await assertFails(setDoc(doc(como('comercial'), 'rutas', 'nueva'), derivada('coord', { clave_normalizada: 'g|h|p' })));
});

test('3. el comercial no crea una maestra (tipo parametro)', async () => {
  await assertFails(setDoc(doc(como('comercial'), 'rutas', 'nueva'), {
    ...derivada('comercial', { clave_normalizada: 'g|h|p' }), tipo: 'parametro',
  }));
});

test('4. el comercial edita su propia derivada (km, y desactivarla)', async () => {
  const ref = doc(como('comercial'), 'rutas', 'derivadaComercial');
  await assertSucceeds(updateDoc(ref, { km: 90 }));
  await assertSucceeds(updateDoc(ref, { estado: 'inactivo' }));
});

test('5. el comercial no edita la derivada de otro', async () => {
  await assertFails(updateDoc(doc(como('comercial'), 'rutas', 'derivadaCoord'), { km: 90 }));
});

test('6. el comercial no cambia clave_normalizada, tipo ni creado_por_uid de la suya', async () => {
  const ref = doc(como('comercial'), 'rutas', 'derivadaComercial');
  await assertFails(updateDoc(ref, { clave_normalizada: 'x|y|z' }));
  await assertFails(updateDoc(ref, { tipo: 'parametro' }));
  await assertFails(updateDoc(ref, { creado_por_uid: 'coord' }));
});

test('7. el comercial no edita una maestra', async () => {
  await assertFails(updateDoc(doc(como('comercial'), 'rutas', 'maestra1'), { tarifa_vigente: 1 }));
});

test('8. el comercial lee las maestras (y las derivadas)', async () => {
  const db = como('comercial');
  await assertSucceeds(getDoc(doc(db, 'rutas', 'maestra1')));
  await assertSucceeds(getDocs(collection(db, 'rutas')));
});

/* -----------------------------------------------------------------------------
 * Regresión: el coordinador sigue igual; el transportista no entra
 * -------------------------------------------------------------------------- */

test('9. el coordinador sigue creando su derivada, y no una maestra', async () => {
  const db = como('coord');
  await assertSucceeds(setDoc(doc(db, 'rutas', 'nuevaC'), derivada('coord', { clave_normalizada: 'g|h|p' })));
  await assertFails(setDoc(doc(db, 'rutas', 'nuevaM'), { ...derivada('coord', { clave_normalizada: 'i|j|p' }), tipo: 'parametro' }));
});

test('10. el transportista no lee rutas', async () => {
  const db = como('transp');
  await assertFails(getDoc(doc(db, 'rutas', 'maestra1')));
  await assertFails(getDocs(collection(db, 'rutas')));
});

test('11. el transportista no crea derivadas', async () => {
  await assertFails(setDoc(doc(como('transp'), 'rutas', 'nueva'), derivada('transp', { clave_normalizada: 'g|h|p' })));
});
