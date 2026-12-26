/**
 * Plain SQL migrations, applied in order and never edited once released.
 * `publicMigrations` run once. `tenantMigrations` run inside every tenant's own schema.
 */
export type Migration = { name: string; sql: string };

export const publicMigrations: Migration[] = [
  {
    name: '0001_init',
    sql: `
      CREATE TABLE public.tenants (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name text NOT NULL,
        schema_name text NOT NULL UNIQUE,
        status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        screen_limit integer NOT NULL DEFAULT 5 CHECK (screen_limit BETWEEN 1 AND 200),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.users (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        email text NOT NULL UNIQUE CHECK (email = lower(email)),
        name text NOT NULL DEFAULT '',
        password_hash text,
        is_super_admin boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.memberships (
        user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        tenant_id integer NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
        role text NOT NULL CHECK (role IN ('admin', 'staff')),
        PRIMARY KEY (user_id, tenant_id)
      );
      CREATE INDEX memberships_by_tenant ON public.memberships (tenant_id);
      CREATE TABLE public.sessions (
        token_hash text PRIMARY KEY,
        user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX sessions_by_user ON public.sessions (user_id);
      CREATE TABLE public.password_links (
        token_hash text PRIMARY KEY,
        user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE TABLE public.tv_devices (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        token_hash text NOT NULL UNIQUE,
        pair_code text UNIQUE,
        tenant_id integer REFERENCES public.tenants(id) ON DELETE SET NULL,
        screen_id integer,
        last_screen_name text,
        last_seen timestamptz NOT NULL DEFAULT now(),
        CHECK ((tenant_id IS NULL) OR (screen_id IS NOT NULL)),
        UNIQUE (tenant_id, screen_id)
      );
      CREATE TABLE public.audit_log (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
        tenant_id integer REFERENCES public.tenants(id) ON DELETE SET NULL,
        action text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_log_by_time ON public.audit_log (created_at DESC);
      CREATE TABLE public.login_attempts (
        key text NOT NULL,
        at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX login_attempts_by_key ON public.login_attempts (key, at);
    `,
  },
  {
    name: '0002_monthly_price',
    sql: `
      ALTER TABLE public.tenants
        ADD COLUMN price numeric(12,2) CHECK (price >= 0),
        ADD COLUMN currency text NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
        ADD COLUMN paid_until date;
      CREATE TABLE public.payments (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        tenant_id integer NOT NULL REFERENCES public.tenants(id),
        amount numeric(12,2) NOT NULL CHECK (amount >= 0),
        currency text NOT NULL,
        paid_on date NOT NULL,
        covers_from date NOT NULL,
        covers_to date NOT NULL,
        paid_until_before date,
        note text NOT NULL DEFAULT '',
        recorded_by integer REFERENCES public.users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX payments_by_tenant ON public.payments (tenant_id, id DESC);
    `,
  },
  {
    name: '0003_basic_price',
    sql: `
      ALTER TABLE public.tenants ALTER COLUMN currency SET DEFAULT 'QAR', ALTER COLUMN price SET DEFAULT 99;
      UPDATE public.tenants SET price = 99, currency = 'QAR' WHERE price IS NULL;
    `,
  },
];

export const tenantMigrations: Migration[] = [
  {
    name: '0001_init',
    sql: `
      CREATE TABLE settings (
        only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
        play_mode text NOT NULL DEFAULT 'shuffle' CHECK (play_mode IN ('shuffle', 'order')),
        allow_repeat boolean NOT NULL DEFAULT false
      );
      INSERT INTO settings DEFAULT VALUES;
      CREATE TABLE screens (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name text NOT NULL,
        orientation text NOT NULL DEFAULT 'landscape' CHECK (orientation IN ('landscape', 'portrait')),
        turn smallint NOT NULL DEFAULT 0 CHECK (turn IN (0, 90, 270)),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX screens_name ON screens (lower(name));
      CREATE TABLE creatives (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        title text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('image', 'video')),
        status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'failed')),
        error text,
        folder text NOT NULL,
        source text,
        source_rev integer NOT NULL DEFAULT 1,
        width integer,
        height integer,
        duration real NOT NULL DEFAULT 10 CHECK (duration > 0),
        enabled boolean NOT NULL DEFAULT true,
        position integer NOT NULL,
        all_screens boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX creatives_by_position ON creatives (position);
      CREATE TABLE creative_layouts (
        creative_id integer NOT NULL REFERENCES creatives(id) ON DELETE CASCADE,
        orientation text NOT NULL CHECK (orientation IN ('landscape', 'portrait')),
        fit text NOT NULL DEFAULT 'contain' CHECK (fit IN ('cover', 'contain')),
        zoom real NOT NULL DEFAULT 1,
        x real NOT NULL DEFAULT 0,
        y real NOT NULL DEFAULT 0,
        rotation smallint NOT NULL DEFAULT 0 CHECK (rotation IN (0, 90, 180, 270)),
        background text NOT NULL DEFAULT 'blur' CHECK (background IN ('blur', 'black', 'white')),
        PRIMARY KEY (creative_id, orientation)
      );
      CREATE TABLE creative_screens (
        creative_id integer NOT NULL REFERENCES creatives(id) ON DELETE CASCADE,
        screen_id integer NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
        PRIMARY KEY (creative_id, screen_id)
      );
      CREATE INDEX creative_screens_by_screen ON creative_screens (screen_id);
      CREATE TABLE rendered_files (
        creative_id integer NOT NULL REFERENCES creatives(id) ON DELETE CASCADE,
        variant text NOT NULL,
        render_key text NOT NULL,
        file text NOT NULL,
        PRIMARY KEY (creative_id, variant)
      );
    `,
  },
  {
    name: '0002_show_name',
    sql: `ALTER TABLE settings ADD COLUMN show_name boolean NOT NULL DEFAULT true;`,
  },
];
