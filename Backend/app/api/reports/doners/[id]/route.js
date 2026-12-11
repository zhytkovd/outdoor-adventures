import { requireStaff } from "../../../../../lib/staffAuth";

import {
  getDonorById,
  updateDonorInfo,
  deleteDonor,
} from "../../../../../lib/reports/reports";

import {
  validateId,
  validateDonorData,
} from "../../../../../lib/reports/validation";

// GET /api/reports/donors/[id]
export async function GET(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const donorId = validateId(id);

    if (donorId === null) {
      return Response.json(
        { error: "Invalid donor ID" },
        { status: 400 }
      );
    }

    const data = await getDonorById(donorId);

    if (!data) {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    return Response.json(data);

  } catch (error) {
    console.error("Failed to retrieve donor:", error);

    return Response.json(
      { error: "Failed to retrieve donor" },
      { status: 500 }
    );
  }
}

// PUT /api/reports/donors/[id]
export async function PUT(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const donorId = validateId(id);

    if (donorId === null) {
      return Response.json(
        { error: "Invalid donor ID" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const validationError = validateDonorData(body, true);

    if (validationError) {
      return Response.json(
        { error: validationError },
        { status: 400 }
      );
    }

    const result = await updateDonorInfo(donorId, body);

    if (result.affectedRows === 0) {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    return Response.json({
      message: "Donor updated successfully",
    });

  } catch (error) {
    console.error("Failed to update donor:", error);

    return Response.json(
      { error: "Failed to update donor" },
      { status: 500 }
    );
  }
}

// DELETE /api/reports/donors/[id]
export async function DELETE(request, { params }) {
  const { denied } = await requireStaff(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const donorId = validateId(id);

    if (donorId === null) {
      return Response.json(
        { error: "Invalid donor ID" },
        { status: 400 }
      );
    }

    const deleted = await deleteDonor(donorId);

    if (!deleted) {
      return Response.json(
        { error: "Donor not found" },
        { status: 404 }
      );
    }

    return Response.json({
      message: "Donor deleted successfully",
    });

  } catch (error) {
    console.error("Failed to delete donor:", error);

    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return Response.json(
        { error: "Cannot delete donor with existing contributions" },
        { status: 409 }
      );
    }

    return Response.json(
      { error: "Failed to delete donor" },
      { status: 500 }
    );
  }
}