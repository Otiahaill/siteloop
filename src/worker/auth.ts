import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { hashPassword as hashBetterPassword, verifyPassword as verifyBetterPassword } from "better-auth/crypto";
import { organization } from "better-auth/plugins";
import { twoFactor as twoFactorPlugin } from "better-auth/plugins/two-factor";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { drizzle } from "drizzle-orm/d1";
import { verifyPassword as verifyLegacyPassword } from "./crypto";
import {
  accounts,
  authSessions,
  invitations,
  memberships,
  organizations,
  twoFactor,
  users,
  verifications,
} from "./db/schema";

const statement = {
  ...defaultStatements,
} as const;

const ac = createAccessControl(statement);

const ownerRole = ac.newRole({
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
  team: ["create", "update", "delete"],
  ac: ["create", "read", "update", "delete"],
});

const managerRole = ac.newRole({
  organization: ["update"],
  member: ["create", "update"],
  invitation: ["create", "cancel"],
  team: ["create", "update"],
  ac: ["read"],
});

const technicianRole = ac.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: ["read"],
});

const NATIVE_ORIGINS = ["https://localhost", "http://localhost", "capacitor://localhost", "ionic://localhost"];

export type AuthEnv = Env & {
  BETTER_AUTH_SECRET?: string;
  SESSION_SECRET?: string;
  BETTER_AUTH_URL?: string;
  APP_ENV?: string;
  ENVIRONMENT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_BUSINESS_REVIEWS?: string;
  GBP_TOKEN_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  LEAD_ALERT_FROM?: string;
  LEAD_ALERT_TO?: string;
  CF_ACCESS_AUD?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  ADMIN_DEV_BYPASS?: string;
  PADDLE_WEBHOOK_SECRET?: string;
  PAYSTACK_SECRET_KEY?: string;
  HEMPROD_ORG_ID?: string;
};

export function googleConfigured(env: AuthEnv) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function authSecret(env: AuthEnv) {
  return env.BETTER_AUTH_SECRET || env.SESSION_SECRET;
}

export function createAuth(env: AuthEnv, request: Request) {
  const db = drizzle(env.DB);
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const crossSite = Boolean(origin && NATIVE_ORIGINS.includes(origin));
  const google = googleConfigured(env)
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID as string,
          clientSecret: env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : undefined;

  return betterAuth({
    appName: "Site Loop",
    secret: authSecret(env),
    baseURL: env.BETTER_AUTH_URL || url.origin,
    basePath: "/api/auth",
    trustedOrigins: [
      url.origin,
      "https://app.siteloop.site",
      "https://staging.siteloop.site",
      "https://admin.siteloop.site",
      "https://admin-staging.siteloop.site",
      ...NATIVE_ORIGINS,
    ],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        users,
        auth_session: authSessions,
        account: accounts,
        verification: verifications,
        organizations,
        memberships,
        invitation: invitations,
        twoFactor,
      },
    }),
    emailAndPassword: {
      enabled: true,
      password: {
        hash: (password) => hashBetterPassword(password),
        verify: async ({ hash, password }) => {
          if (hash.startsWith("pbkdf2$")) return verifyLegacyPassword(password, hash);
          return verifyBetterPassword({ hash, password });
        },
      },
    },
    socialProviders: google,
    user: {
      modelName: "users",
      additionalFields: {
        phone: { type: "string", required: false, defaultValue: "", input: true },
        passwordHash: { type: "string", required: false, defaultValue: "", input: false, returned: false },
        platformAdmin: { type: "boolean", required: false, defaultValue: false, input: false },
        twoFactorEnabled: { type: "boolean", required: false, defaultValue: false, input: false },
      },
    },
    session: {
      modelName: "auth_session",
      additionalFields: {},
    },
    account: {
      modelName: "account",
    },
    verification: {
      modelName: "verification",
    },
    plugins: [
      twoFactorPlugin({
        issuer: "Site Loop Admin",
        totpOptions: { digits: 6, period: 30 },
      }),
      organization({
        ac,
        roles: {
          owner: ownerRole,
          manager: managerRole,
          technician: technicianRole,
        },
        creatorRole: "owner",
        membershipLimit: 100,
        invitationExpiresIn: 60 * 60 * 24 * 7,
        requireEmailVerificationOnInvitation: false,
        sendInvitationEmail: async () => undefined,
        schema: {
          organization: {
            modelName: "organizations",
            additionalFields: {
              onboardingCompleted: { type: "boolean", required: false, defaultValue: false },
              plan: { type: "string", required: false, defaultValue: "team" },
              seatLimit: { type: "number", required: false, defaultValue: 5 },
              extraSeats: { type: "number", required: false, defaultValue: 0 },
            },
          },
          member: {
            modelName: "memberships",
            additionalFields: {
              technicianId: { type: "string", required: false },
            },
          },
          invitation: {
            modelName: "invitation",
            additionalFields: {
              name: { type: "string", required: false, defaultValue: "" },
              phone: { type: "string", required: false, defaultValue: "" },
              trade: { type: "string", required: false, defaultValue: "" },
              technicianId: { type: "string", required: false },
            },
          },
        },
      }),
    ],
    advanced: {
      defaultCookieAttributes: {
        sameSite: crossSite ? "none" : "lax",
        secure: crossSite || url.protocol === "https:",
        httpOnly: true,
        path: "/",
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
