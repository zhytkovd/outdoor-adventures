import { requireStaff } from "../../../../../lib/staffAuth";

import {
  getContributionById,
  updateContributionInfo,
  deleteContribution,
  getDonorById,
} from "../../../../../lib/reports/reports";

import {
  validateId,
  validateContributionData,
} from "../../../../../lib/reports/validation";

// GET /api/reports/contributions/[id]
export async function GET(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const contributionId = validateId(id);

    if (contributionId === null) {
      return Response.json(
        { error: "Invalid contribution ID" },
        { status: 400 }
      );
    }

    const data = await getContributionById(contributionId);

    if (!data) {
      return Response.json(
        { error: "Contribution not found" },
        { status: 404 }
      );
    }

    return Response.json(data);

  } catch (error) {
    console.error("Failed to retrieve contribution:", error);

    return Response.json(
      { error: "Failed to retrieve contribution" },
      { status: 500 }
    );
  }
}

// PUT /api/reports/contributions/[id]
export async function PUT(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const contributionId = validateId(id);

    if (contributionId === null) {
      return Response.json(
        { error: "Invalid contribution ID" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);

    const validationError = validateContributionData(body, true);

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

    const result = await updateContributionInfo(
      contributionId,
      body
    );

    if (result.affectedRows === 0) {
      return Response.json(
        { error: "Contribution not found" },
        { status: 404 }
      );
    }

    return Response.json({
      message: "Contribution updated successfully",
    });

  } catch (error) {
    console.error("Failed to update contribution:", error);

    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    return Response.json(
      { error: "Failed to update contribution" },
      { status: 500 }
    );
  }
}

// DELETE /api/reports/contributions/[id]
export async function DELETE(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const contributionId = validateId(id);

    if (contributionId === null) {
      return Response.json(
        { error: "Invalid contribution ID" },
        { status: 400 }
      );
    }

    const deleted = await deleteContribution(contributionId);

    if (!deleted) {
      return Response.json(
        { error: "Contribution not found" },
        { status: 404 }
      );
    }

    return Response.json({
      message: "Contribution deleted successfully",
    });

  } catch (error) {
    console.error("Failed to delete contribution:", error);

    return Response.json(
      { error: "Failed to delete contribution" },
      { status: 500 }
    );
  }
}