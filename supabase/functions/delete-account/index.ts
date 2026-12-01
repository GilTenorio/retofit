// RetoFit · Edge Function: eliminar mi cuenta.
//
// 1. Verifica la sesión del usuario (token de acceso en Authorization: Bearer …).
// 2. Exige la confirmación { "confirm": "DELETE" } en el cuerpo.
// 3. prepare_account_deletion(): pasa la administración de sus retos a otra persona o cancela los vacíos.
// 4. Borra sus archivos (avatar y fotos de progreso) y al final el usuario de Auth;
//    todo lo demás se borra en cascada en PostgreSQL.
//
// La llave de servicio solo existe aquí, en el servidor (variable que Supabase inyecta). Nunca en la app.
// Sin dependencias: usa las APIs REST de Auth, PostgREST y Storage con fetch.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const USER_BUCKETS = ['avatars', 'progress-photos'];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'not_authenticated' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json({ error: 'server_not_configured' }, 500);
  // Las llaves secretas nuevas (sb_secret_…) van solo en apikey; las JWT antiguas también como Bearer.
  const admin: Record<string, string> = { apikey: serviceKey, 'Content-Type': 'application/json' };
  if (serviceKey.startsWith('eyJ')) admin['Authorization'] = `Bearer ${serviceKey}`;

  // ¿Quién es? Auth valida el token del usuario.
  const userRes = await fetch(`${url}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: `Bearer ${token}` } });
  if (!userRes.ok) return json({ error: 'not_authenticated' }, 401);
  const user = (await userRes.json()) as { id?: string };
  if (!user.id) return json({ error: 'not_authenticated' }, 401);

  const body = await req.json().catch(() => ({}));
  if ((body as { confirm?: unknown }).confirm !== 'DELETE') return json({ error: 'confirmation_required' }, 400);

  const prep = await fetch(`${url}/rest/v1/rpc/prepare_account_deletion`, {
    method: 'POST', headers: admin, body: JSON.stringify({ p_user_id: user.id }),
  });
  if (!prep.ok) {
    console.error('prepare_account_deletion', prep.status, await prep.text());
    return json({ error: 'prepare_failed' }, 500);
  }
  const summary = (await prep.json()) as Record<string, number>;

  // Archivos del usuario: carpeta <user id>/ en cada bucket personal.
  for (const bucket of USER_BUCKETS) {
    for (let round = 0; round < 20; round++) {
      const list = await fetch(`${url}/storage/v1/object/list/${bucket}`, {
        method: 'POST', headers: admin, body: JSON.stringify({ prefix: `${user.id}/`, limit: 100, offset: 0 }),
      });
      const files = list.ok ? ((await list.json()) as { name: string; id: string | null }[]).filter((f) => f.id) : [];
      if (!files.length) break;
      const removed = await fetch(`${url}/storage/v1/object/${bucket}`, {
        method: 'DELETE', headers: admin, body: JSON.stringify({ prefixes: files.map((f) => `${user.id}/${f.name}`) }),
      });
      if (!removed.ok) {
        console.error('storage remove', bucket, removed.status, await removed.text());
        break;
      }
    }
  }

  const del = await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers: admin });
  if (!del.ok) {
    console.error('deleteUser', del.status, await del.text());
    return json({ error: 'delete_failed' }, 500);
  }
  return json({ ok: true, ...summary });
});
