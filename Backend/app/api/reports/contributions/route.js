import { requireStaff } from "../../../../lib/staffAuth";

import {
  getContributions,
  createContribution,
  getDonorById,
} from "../../../../lib/reports/reports";

import {
  validateContributionData,
} from "../../../../lib/reports/validation";

// GET /api/reports/contributions
export async function GET(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const data = await getContributions();
    return Response.json(data);

  } catch (error) {
    console.error("Failed to retrieve contributions:", error);

    return Response.json(
      { error: "Failed to retrieve contributions" },
      { status: 500 }
    );
  }
}

// POST /api/reports/contributions
export async function POST(request) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);

    const validationError = validateContributionData(body);

    if (validationError) {
      return Response.json(
        { error: validationError },
        { status: 400 }
      );
    }

    const donor = await getDonorById(body.donor_id);

    if (!donor) {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    const contributionId = await createContribution(body);

    return Response.json(
      {
        message: "Contribution created successfully",
        contribution_id: contributionId,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("Failed to create contribution:", error);

    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    return Response.json(
      { error: "Failed to create contribution" },
      { status: 500 }
    );
  }
}
