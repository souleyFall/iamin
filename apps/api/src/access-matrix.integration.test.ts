/**
 * Matrice des droits : chaque route non publique est réellement appelée par quelqu'un qui n'y a pas
 * droit. La liste vient des métadonnées de l'application : une route ajoutée plus tard est essayée
 * sans qu'on y pense. Complète `route-policy.test.ts`, qui vérifie les déclarations.
 */
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { GroupRole, Role } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module';
import { IS_PUBLIC, ROLES } from './auth/guards';
import {
  Client,
  createUser,
  randomPassword,
  resetDatabase,
  startApp,
  testDatabaseUrl,
  type TestApp,
} from './auth/test-harness';
import { GROUP_ACCESS, type GroupAccessOptions } from './groups/group.guard';

interface Route {
  method: string;
  path: string;
  isPublic: boolean;
  roles: Role[];
  group?: GroupAccessOptions;
}

const PASSWORD = randomPassword();

describe.skipIf(!testDatabaseUrl)('matrice des droits (base réelle)', () => {
  let t: TestApp;
  let routes: Route[];
  let ids: Record<string, string>;
  const outsider = () => login('intrus');
  const admin = () => login('simple');

  async function login(username: string) {
    const client = new Client(t.url);
    expect((await client.login(username, PASSWORD)).status).toBe(200);
    return client;
  }

  /** Les vrais identifiants du groupe visé : un refus ne doit rien au hasard d'un identifiant faux. */
  const url = (path: string) =>
    path.replace(/:(\w+)/g, (_, name: string) => ids[name] ?? randomUUID());

  const snapshot = async () =>
    JSON.stringify(
      await Promise.all([
        t.prisma.group.findMany({ orderBy: { id: 'asc' } }),
        t.prisma.groupMember.findMany({ orderBy: [{ groupId: 'asc' }, { userId: 'asc' }] }),
        t.prisma.tournament.findMany({ orderBy: { id: 'asc' } }),
        t.prisma.registration.findMany({ orderBy: { id: 'asc' } }),
        t.prisma.invitation.count(),
        t.prisma.resetTicket.count(),
        t.prisma.feedback.count(),
      ]),
    );

  /** Appelle chaque route et rend celles dont le statut n'est pas un refus attendu. */
  async function accepted(client: Client, targets: Route[], refusals: number[]) {
    const wrong: string[] = [];
    for (const r of targets) {
      const body = r.method === 'GET' ? undefined : {};
      const { status } = await client.request(r.method, url(r.path), body);
      if (!refusals.includes(status)) wrong.push(`${r.method} ${r.path} -> ${status}`);
    }
    return wrong;
  }

  beforeAll(async () => {
    t = await startApp();
    await resetDatabase(t.prisma);
    const controllers = (AppModule.register({ nodeEnv: 'test', logLevel: 'silent' } as never)
      .controllers ?? []) as (new () => object)[];
    routes = controllers.flatMap((controller) => {
      const proto = controller.prototype as Record<string, unknown>;
      return Object.getOwnPropertyNames(proto).flatMap((name) => {
        const handler = proto[name];
        if (typeof handler !== 'function') return [];
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) return [];
        const meta = (key: string): unknown =>
          Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, controller);
        const path = [
          Reflect.getMetadata(PATH_METADATA, controller) as string,
          Reflect.getMetadata(PATH_METADATA, handler) as string,
        ]
          .join('/')
          .replace(/\/+/g, '/')
          .replace(/^(?!\/)/, '/')
          .replace(/(?<=.)\/$/, '');
        return [
          {
            method: RequestMethod[method]!,
            path,
            isPublic: meta(IS_PUBLIC) === true,
            roles: (meta(ROLES) as Role[] | undefined) ?? [],
            group: meta(GROUP_ACCESS) as GroupAccessOptions | undefined,
          },
        ];
      });
    });

    const user = (username: string) =>
      createUser(t.prisma, { username, password: PASSWORD, role: Role.MEMBER });
    const [chef, simple, intrus] = await Promise.all([
      user('chef'),
      user('simple'),
      user('intrus'),
    ]);
    const target = await t.prisma.group.create({ data: { name: 'Visé' } });
    const other = await t.prisma.group.create({ data: { name: 'Autre' } });
    await t.prisma.groupMember.createMany({
      data: [
        { groupId: target.id, userId: chef.id, role: GroupRole.SUPER_ADMIN },
        { groupId: target.id, userId: simple.id, role: GroupRole.ADMIN },
        { groupId: other.id, userId: intrus.id, role: GroupRole.SUPER_ADMIN },
      ],
    });
    const owner = await login('chef');
    const tournament = (
      await owner.request('POST', `/groups/${target.id}/tournaments`, {
        name: 'Coupe',
        format: 'ELIMINATION',
        capacity: 4,
      })
    ).body as { id: string };
    const registration = (
      await owner.request(
        'POST',
        `/groups/${target.id}/tournaments/${tournament.id}/registrations`,
        {
          name: 'Joueur',
        },
      )
    ).body as { id: string };
    ids = {
      groupId: target.id,
      tournamentId: tournament.id,
      registrationId: registration.id,
      userId: chef.id,
    };
  });

  afterAll(async () => {
    await t.close();
  });

  it('recense bien les routes', () => {
    expect(routes.filter((r) => !r.isPublic).length).toBeGreaterThan(30);
    expect(routes.filter((r) => r.group).length).toBeGreaterThan(20);
  });

  it('un visiteur sans compte n’entre sur aucune route privée', async () => {
    const before = await snapshot();
    const targets = routes.filter((r) => !r.isPublic);
    expect(await accepted(new Client(t.url), targets, [401])).toEqual([]);
    expect(await snapshot()).toBe(before);
  });

  it('le chef d’un autre groupe ne voit ni ne modifie rien du groupe visé', async () => {
    const before = await snapshot();
    const targets = routes.filter((r) => r.path.includes(':groupId'));
    expect(await accepted(await outsider(), targets, [403, 404])).toEqual([]);
    expect(await snapshot()).toBe(before);
  });

  it('un admin simple n’a pas les droits du super admin de son groupe', async () => {
    const before = await snapshot();
    const targets = routes.filter((r) => r.group && !r.group.roles.includes(GroupRole.ADMIN));
    expect(targets.length).toBeGreaterThan(0);
    expect(await accepted(await admin(), targets, [403])).toEqual([]);
    expect(await snapshot()).toBe(before);
  });

  it('un compte ordinaire n’atteint aucune route réservée à un rôle de plateforme', async () => {
    const before = await snapshot();
    const targets = routes.filter((r) => r.roles.length > 0 && !r.roles.includes(Role.MEMBER));
    expect(targets.length).toBeGreaterThan(5);
    expect(await accepted(await outsider(), targets, [403])).toEqual([]);
    expect(await snapshot()).toBe(before);
  });
});
