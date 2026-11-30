import pool from '../../../../db';

export const dynamic = 'force-dynamic';

// POST /api/rentals/auth
// Verifies renter identity, active status, and role against `users` table
// (Backend/database/schema.sql). Creates a new renter record on first sign-in.
export async function POST(request) {
  try {
    const body = await request.json();
    const bNumber = String(body.bNumber || '').trim().toUpperCase();
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    const requestedRole = String(body.userType || 'student').trim().toLowerCase();

    if (!/^B\d{8}$/.test(bNumber)) {
      return Response.json(
        { error: 'B# must be B followed by 8 digits (e.g. B01234567).' },
        { status: 400 }
      );
    }
    if (!email || !email.endsWith('@berea.edu') || email.length <= '@berea.edu'.length) {
      return Response.json(
        { error: 'A valid @berea.edu email address is required.' },
        { status: 400 }
      );
    }
    if (!fullName) {
      return Response.json({ error: 'Full name is required.' }, { status: 400 });
    }
    if (requestedRole === 'oap') {
      return Response.json(
        { error: 'OAP staff must sign in through the Staff Portal (/staff).' },
        { status: 403 }
      );
    }
    if (!['student', 'faculty', 'staff'].includes(requestedRole)) {
      return Response.json({ error: 'Invalid role selected.' }, { status: 400 });
    }

    const [rows] = await pool.query(
      `SELECT bnumber, email, name, role, is_active FROM users WHERE bnumber = ?`,
      [bNumber]
    );

    if (rows.length > 0) {
      const dbUser = rows[0];
      if (!dbUser.is_active) {
        return Response.json(
          { error: 'Your account has been deactivated. Contact outdooradventures@berea.edu for help.' },
          { status: 403 }
        );
      }

      if ((requestedRole === 'faculty' || requestedRole === 'staff') && dbUser.role === 'student') {
        return Response.json(
          { error: 'Your B# is registered as a student and is not authorized for Faculty/Staff access.' },
          { status: 403 }
        );
      }

      return Response.json({
        userId: `U-${dbUser.bnumber.replace(/^B/i, '')}`,
        bNumber: dbUser.bnumber,
        email: dbUser.email,
        fullName: dbUser.name,
        userType: dbUser.role,
      });
    }

    // Check if email already exists under a different B#
    const [emailRows] = await pool.query(
      `SELECT bnumber FROM users WHERE email = ?`,
      [email]
    );
    if (emailRows.length > 0) {
      return Response.json(
        { error: 'This @berea.edu email is already associated with a different B#.' },
        { status: 409 }
      );
    }

    await pool.query(
      `INSERT INTO users (bnumber, email, name, role, is_active) VALUES (?, ?, ?, ?, TRUE)`,
      [bNumber, email, fullName, requestedRole]
    );

    return Response.json({
      userId: `U-${bNumber.replace(/^B/i, '')}`,
      bNumber,
      email,
      fullName,
      userType: requestedRole,
    });
  } catch (error) {
    console.error('POST /api/rentals/auth failed:', error);
    return Response.json(
      { error: 'Could not verify credentials against the database.' },
      { status: 500 }
    );
  }
}
