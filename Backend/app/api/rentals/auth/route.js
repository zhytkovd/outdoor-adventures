import { NextResponse } from 'next/server';
import pool from '../../../../db';
import {
  RENTER_SESSION_COOKIE,
  createRenterSessionToken,
  getRenterSession,
  renterSessionCookieOptions,
} from '../../../../lib/rentals/renterAuth';

export const dynamic = 'force-dynamic';

const BEREA_EMAIL_REGEX = /^[a-z0-9._%+-]+@berea\.edu$/i;

function normalizeName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// GET /api/rentals/auth
// Returns the currently signed-in renter session (if any).
export async function GET(request) {
  try {
    const renter = await getRenterSession(request);
    return NextResponse.json({
      authenticated: Boolean(renter),
      user: renter,
    });
  } catch (error) {
    console.error('GET /api/rentals/auth failed:', error);
    return NextResponse.json({ authenticated: false, user: null }, { status: 500 });
  }
}

// DELETE /api/rentals/auth
// Clears the renter session cookie on sign-out.
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(RENTER_SESSION_COOKIE, '', {
    ...renterSessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}

// POST /api/rentals/auth
// Verifies renter identity, active status, email match, and role against `users` table
// (Backend/database/schema.sql). Creates a new renter record on first sign-in and
// issues an HttpOnly signed renter session cookie.
export async function POST(request) {
  try {
    const body = await request.json();
    const bNumber = String(body.bNumber || '').trim().toUpperCase();
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    const requestedRole = String(body.userType || 'student').trim().toLowerCase();

    if (!/^B\d{8}$/.test(bNumber)) {
      return NextResponse.json(
        { error: 'B# must be B followed by 8 digits (e.g. B01234567).' },
        { status: 400 }
      );
    }
    if (!email || !BEREA_EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'A valid @berea.edu email address is required.' },
        { status: 400 }
      );
    }
    if (!fullName) {
      return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
    }
    if (requestedRole === 'oap') {
      return NextResponse.json(
        { error: 'OAP staff must sign in through the Staff Portal (/staff).' },
        { status: 403 }
      );
    }
    if (!['student', 'faculty', 'staff'].includes(requestedRole)) {
      return NextResponse.json({ error: 'Invalid role selected.' }, { status: 400 });
    }

    const [rows] = await pool.query(
      `SELECT bnumber, email, name, role, is_active FROM users WHERE bnumber = ?`,
      [bNumber]
    );

    if (rows.length > 0) {
      const dbUser = rows[0];
      if (!dbUser.is_active) {
        return NextResponse.json(
          { error: 'Your account has been deactivated. Contact outdooradventures@berea.edu for help.' },
          { status: 403 }
        );
      }

      if ((requestedRole === 'faculty' || requestedRole === 'staff') && dbUser.role === 'student') {
        return NextResponse.json(
          { error: 'Your B# is registered as a student and is not authorized for Faculty/Staff access.' },
          { status: 403 }
        );
      }

      const dbEmail = String(dbUser.email || '').trim().toLowerCase();
      let effectiveEmail = dbEmail;

      if (dbEmail) {
        if (dbEmail !== email) {
          return NextResponse.json(
            { error: 'B# and @berea.edu email do not match our records.' },
            { status: 401 }
          );
        }
      } else {
        // Legacy / manual walk-in record with a blank or null email:
        // Require name verification against the stored record so a stranger
        // cannot claim the account solely by guessing a B#, then backfill email.
        const dbName = normalizeName(dbUser.name);
        if (dbName && dbName !== normalizeName(fullName)) {
          return NextResponse.json(
            { error: 'B# and full name do not match our records.' },
            { status: 401 }
          );
        }

        const [emailOwnerRows] = await pool.query(
          `SELECT bnumber FROM users WHERE LOWER(TRIM(email)) = ? AND bnumber <> ?`,
          [email, dbUser.bnumber]
        );
        if (emailOwnerRows.length > 0) {
          return NextResponse.json(
            { error: 'This @berea.edu email is already associated with a different B#.' },
            { status: 409 }
          );
        }

        await pool.query(
          `UPDATE users SET email = ? WHERE bnumber = ?`,
          [email, dbUser.bnumber]
        );
        effectiveEmail = email;
      }

      const response = NextResponse.json({
        userId: `U-${dbUser.bnumber.replace(/^B/i, '')}`,
        bNumber: dbUser.bnumber,
        email: effectiveEmail,
        fullName: dbUser.name,
        userType: dbUser.role,
      });
      response.cookies.set(
        RENTER_SESSION_COOKIE,
        createRenterSessionToken(dbUser.bnumber, effectiveEmail),
        renterSessionCookieOptions()
      );
      return response;
    }

    // Check if email already exists under a different B#
    const [emailRows] = await pool.query(
      `SELECT bnumber FROM users WHERE LOWER(TRIM(email)) = ?`,
      [email]
    );
    if (emailRows.length > 0) {
      return NextResponse.json(
        { error: 'This @berea.edu email is already associated with a different B#.' },
        { status: 409 }
      );
    }

    await pool.query(
      `INSERT INTO users (bnumber, email, name, role, is_active) VALUES (?, ?, ?, ?, TRUE)`,
      [bNumber, email, fullName, requestedRole]
    );

    const response = NextResponse.json({
      userId: `U-${bNumber.replace(/^B/i, '')}`,
      bNumber,
      email,
      fullName,
      userType: requestedRole,
    });
    response.cookies.set(
      RENTER_SESSION_COOKIE,
      createRenterSessionToken(bNumber, email),
      renterSessionCookieOptions()
    );
    return response;
  } catch (error) {
    console.error('POST /api/rentals/auth failed:', error);
    return NextResponse.json(
      { error: 'Could not verify credentials against the database.' },
      { status: 500 }
    );
  }
}
