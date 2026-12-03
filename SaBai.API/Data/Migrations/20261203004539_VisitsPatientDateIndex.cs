using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class VisitsPatientDateIndex : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Visits_PatientId",
            table: "Visits");

        migrationBuilder.CreateIndex(
            name: "IX_Visits_PatientId_Date",
            table: "Visits",
            columns: new[] { "PatientId", "Date" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Visits_PatientId_Date",
            table: "Visits");

        migrationBuilder.CreateIndex(
            name: "IX_Visits_PatientId",
            table: "Visits",
            column: "PatientId");
    }
}
