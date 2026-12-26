import { bigint, boolean, date, integer, numeric, pgTable, primaryKey, real, smallint, text, timestamp } from 'drizzle-orm/pg-core';

const when = (name: string) => timestamp(name, { withTimezone: true });

/* Shared by everyone: always read from the public schema. Drizzle does not allow
 * pgSchema('public'), so these tables are left unqualified and every search_path
 * ends with public. No tenant table shares a name with one of them. */
export const tenants = pgTable('tenants', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  schemaName: text('schema_name').notNull(),
  status: text('status').$type<'active' | 'suspended'>().notNull().default('active'),
  screenLimit: integer('screen_limit').notNull().default(5),
  /** For one month. Null until a price is agreed. */
  price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).default(99),
  currency: text('currency').notNull().default('QAR'),
  paidUntil: date('paid_until'),
  createdAt: when('created_at').notNull().defaultNow(),
});
export const payments = pgTable('payments', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tenantId: integer('tenant_id').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2, mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  paidOn: date('paid_on').notNull(),
  coversFrom: date('covers_from').notNull(),
  coversTo: date('covers_to').notNull(),
  paidUntilBefore: date('paid_until_before'),
  note: text('note').notNull().default(''),
  recordedBy: integer('recorded_by'),
  createdAt: when('created_at').notNull().defaultNow(),
});
export const users = pgTable('users', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  passwordHash: text('password_hash'),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  createdAt: when('created_at').notNull().defaultNow(),
});
export type Role = 'admin' | 'staff';
export const memberships = pgTable('memberships', {
  userId: integer('user_id').notNull(),
  tenantId: integer('tenant_id').notNull(),
  role: text('role').$type<Role>().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.tenantId] })]);
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull(),
  expiresAt: when('expires_at').notNull(),
});
export const passwordLinks = pgTable('password_links', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull(),
  expiresAt: when('expires_at').notNull(),
});
export const tvDevices = pgTable('tv_devices', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tokenHash: text('token_hash').notNull(),
  pairCode: text('pair_code'),
  tenantId: integer('tenant_id'),
  screenId: integer('screen_id'),
  lastScreenName: text('last_screen_name'),
  lastSeen: when('last_seen').notNull().defaultNow(),
});
export const auditLog = pgTable('audit_log', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  userId: integer('user_id'),
  tenantId: integer('tenant_id'),
  action: text('action').notNull(),
  createdAt: when('created_at').notNull().defaultNow(),
});
export const loginAttempts = pgTable('login_attempts', {
  key: text('key').notNull(),
  at: when('at').notNull().defaultNow(),
});

/* One copy per tenant, found through search_path: use only inside withTenant(). */
export const settings = pgTable('settings', {
  onlyRow: boolean('only_row').primaryKey().default(true),
  playMode: text('play_mode').$type<'shuffle' | 'order'>().notNull().default('shuffle'),
  allowRepeat: boolean('allow_repeat').notNull().default(false),
  showName: boolean('show_name').notNull().default(true),
});
export type Orientation = 'landscape' | 'portrait';
export const screens = pgTable('screens', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  orientation: text('orientation').$type<Orientation>().notNull().default('landscape'),
  turn: smallint('turn').$type<0 | 90 | 270>().notNull().default(0),
  createdAt: when('created_at').notNull().defaultNow(),
});
export const creatives = pgTable('creatives', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  title: text('title').notNull(),
  kind: text('kind').$type<'image' | 'video'>().notNull(),
  status: text('status').$type<'processing' | 'ready' | 'failed'>().notNull().default('processing'),
  error: text('error'),
  folder: text('folder').notNull(),
  source: text('source'),
  sourceRev: integer('source_rev').notNull().default(1),
  width: integer('width'),
  height: integer('height'),
  duration: real('duration').notNull().default(10),
  enabled: boolean('enabled').notNull().default(true),
  position: integer('position').notNull(),
  allScreens: boolean('all_screens').notNull().default(true),
  createdAt: when('created_at').notNull().defaultNow(),
});
export const creativeLayouts = pgTable('creative_layouts', {
  creativeId: integer('creative_id').notNull(),
  orientation: text('orientation').$type<Orientation>().notNull(),
  fit: text('fit').$type<'cover' | 'contain'>().notNull().default('contain'),
  zoom: real('zoom').notNull().default(1),
  x: real('x').notNull().default(0),
  y: real('y').notNull().default(0),
  rotation: smallint('rotation').$type<0 | 90 | 180 | 270>().notNull().default(0),
  background: text('background').$type<'blur' | 'black' | 'white'>().notNull().default('blur'),
}, (t) => [primaryKey({ columns: [t.creativeId, t.orientation] })]);
export const creativeScreens = pgTable('creative_screens', {
  creativeId: integer('creative_id').notNull(),
  screenId: integer('screen_id').notNull(),
}, (t) => [primaryKey({ columns: [t.creativeId, t.screenId] })]);
export const renderedFiles = pgTable('rendered_files', {
  creativeId: integer('creative_id').notNull(),
  variant: text('variant').notNull(),
  renderKey: text('render_key').notNull(),
  file: text('file').notNull(),
}, (t) => [primaryKey({ columns: [t.creativeId, t.variant] })]);
