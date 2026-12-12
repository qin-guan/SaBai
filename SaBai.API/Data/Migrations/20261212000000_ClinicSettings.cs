using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SaBai.API.Data;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
[DbContext(typeof(AppDbContext))]
[Migration("20261212000000_ClinicSettings")]
public partial class _20261212000000_ClinicSettings : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "ClinicSettings",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false),
                FixedVillageEnabled = table.Column<bool>(type: "boolean", nullable: false),
                FixedVillageCodeId = table.Column<Guid>(type: "uuid", nullable: true),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ClinicSettings", x => x.Id);
                table.ForeignKey(
                    name: "FK_ClinicSettings_VillageCodes_FixedVillageCodeId",
                    column: x => x.FixedVillageCodeId,
                    principalTable: "VillageCodes",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "IX_ClinicSettings_FixedVillageCodeId",
            table: "ClinicSettings",
            column: "FixedVillageCodeId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "ClinicSettings");
    }
}
