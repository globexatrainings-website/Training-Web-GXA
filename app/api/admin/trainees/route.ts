import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

// The service-role key never leaves the server. It is only used after the
// caller's own token has been checked against portal_admins.
function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function isPortalAdmin(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || !token) return false;

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) return false;

  const { data: adminRecord } = await client
    .from("portal_admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();

  return Boolean(adminRecord);
}

// Supabase's own messages can name tables, columns and existing accounts, so
// only a short set of known failures is passed back to the browser.
function publicError(error: { code?: string; message: string }) {
  switch (error.code) {
    case "email_exists":
    case "user_already_exists":
      return {
        status: 409,
        message: "An account already uses that email address.",
      };
    case "email_address_invalid":
    case "validation_failed":
      return { status: 400, message: "That email address is not valid." };
    case "user_not_found":
      return { status: 404, message: "No account uses that email address." };
    case "email_provider_disabled":
    case "email_send_failed":
      return {
        status: 502,
        message: "The email could not be sent. Check the email settings in Supabase.",
      };
    default:
      return null;
  }
}

type Body = {
  action?: string;
  email?: string;
  userId?: string;
};

export async function POST(request: NextRequest) {
  const token = (request.headers.get("authorization") ?? "").replace(
    /^Bearer\s+/i,
    ""
  );

  if (!(await isPortalAdmin(token))) {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 }
    );
  }

  const admin = serviceClient();

  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Account management is not configured. Add SUPABASE_SERVICE_ROLE_KEY to the server environment.",
      },
      { status: 503 }
    );
  }

  let body: Body;

  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();

  const fail = (error: { code?: string; message: string }) => {
    console.error("Trainee account action failed:", error.message);

    const known = publicError(error);

    return NextResponse.json(
      { error: known?.message ?? "The account action failed. Try again." },
      { status: known?.status ?? 502 }
    );
  };

  try {
    if (body.action === "list") {
      const { data, error } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });

      if (error) return fail(error);

      return NextResponse.json({
        accounts: data.users.map((user) => ({
          id: user.id,
          email: user.email ?? null,
          last_sign_in_at: user.last_sign_in_at ?? null,
        })),
      });
    }

    if (body.action === "invite") {
      if (!email) {
        return NextResponse.json(
          { error: "Enter the trainee's email address." },
          { status: 400 }
        );
      }

      // No redirectTo: Supabase's configured Site URL decides where the link
      // lands, so a spoofed Host header cannot aim the token elsewhere.
      const { error } = await admin.auth.admin.inviteUserByEmail(email);

      if (error) return fail(error);

      return NextResponse.json({ message: `Invitation sent to ${email}.` });
    }

    if (body.action === "reset") {
      if (!email) {
        return NextResponse.json(
          { error: "Choose the account to reset." },
          { status: 400 }
        );
      }

      const { error } = await admin.auth.resetPasswordForEmail(email);

      if (error) return fail(error);

      return NextResponse.json({
        message: `A password reset email was sent to ${email}.`,
      });
    }

    if (body.action === "revoke") {
      const userId = String(body.userId ?? "");

      if (!userId) {
        return NextResponse.json(
          { error: "Choose the account to remove." },
          { status: 400 }
        );
      }

      // Administrators are managed in the Supabase dashboard, never here.
      const { data: adminRecord } = await admin
        .from("portal_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();

      if (adminRecord) {
        return NextResponse.json(
          { error: "Administrator accounts are managed in Supabase." },
          { status: 400 }
        );
      }

      const { error } = await admin.auth.admin.deleteUser(userId);

      if (error) return fail(error);

      return NextResponse.json({
        message: "The account and its training history were removed.",
      });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Trainee account action crashed:", err);

    return NextResponse.json(
      { error: "The account action failed. Try again." },
      { status: 500 }
    );
  }
}
