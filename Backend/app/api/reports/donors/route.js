import { requireStaff } from "../../../../lib/staffAuth";

import {
  getDonors,
  createDonor,
} from "../../../../lib/reports/reports";

import {
  validateDonorData,
} from "../../../../lib/reports/validation";

// GET /api/reports/donors
export async function GET(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const data = await getDonors();
    return Response.json(data);

  } catch (error) {
    console.error("Failed to retrieve donors:", error);

    return Response.json(
      { error: "Failed to retrieve donors" },
      { status: 500 }
    );
  }
}

// POST /api/reports/donors
export async function POST(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);

    const validationError = validateDonorData(body);

    if (validationError) {
      return Response.json(
        { error: validationError },
        { status: 400 }
      );
    }

    const donorId = await createDonor(body);

    return Response.json(
      {
        message: "Donor created successfully",
        donor_id: donorId,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("Failed to create donor:", error);

    return Response.json(
      { error: "Failed to create donor" },
      { status: 500 }
    );
  }
}
