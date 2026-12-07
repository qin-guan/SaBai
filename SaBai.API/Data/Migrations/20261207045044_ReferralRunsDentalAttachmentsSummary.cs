using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class ReferralRunsDentalAttachmentsSummary : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "ReferralRunId",
            table: "Referrals",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReferralSummary",
            table: "Referrals",
            type: "character varying(255)",
            maxLength: 255,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReferralSummary",
            table: "Consults",
            type: "character varying(255)",
            maxLength: 255,
            nullable: true);

        migrationBuilder.CreateTable(
            name: "DentalAttachments",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                DentalConsultId = table.Column<Guid>(type: "uuid", nullable: false),
                FileId = table.Column<Guid>(type: "uuid", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DentalAttachments", x => x.Id);
                table.ForeignKey(
                    name: "FK_DentalAttachments_DentalConsults_DentalConsultId",
                    column: x => x.DentalConsultId,
                    principalTable: "DentalConsults",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_DentalAttachments_Files_FileId",
                    column: x => x.FileId,
                    principalTable: "Files",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "ReferralRuns",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Date = table.Column<DateOnly>(type: "date", nullable: false),
                Time = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                IsAcceptingNewReferrals = table.Column<bool>(type: "boolean", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                UpdatedByUserId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ReferralRuns", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Referrals_ReferralRunId",
            table: "Referrals",
            column: "ReferralRunId");

        migrationBuilder.CreateIndex(
            name: "IX_DentalAttachments_DentalConsultId_FileId",
            table: "DentalAttachments",
            columns: new[] { "DentalConsultId", "FileId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_DentalAttachments_FileId",
            table: "DentalAttachments",
            column: "FileId");

        migrationBuilder.CreateIndex(
            name: "IX_ReferralRuns_Date_Time",
            table: "ReferralRuns",
            columns: new[] { "Date", "Time" },
            unique: true);

        migrationBuilder.AddForeignKey(
            name: "FK_Referrals_ReferralRuns_ReferralRunId",
            table: "Referrals",
            column: "ReferralRunId",
            principalTable: "ReferralRuns",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Referrals_ReferralRuns_ReferralRunId",
            table: "Referrals");

        migrationBuilder.DropTable(
            name: "DentalAttachments");

        migrationBuilder.DropTable(
            name: "ReferralRuns");

        migrationBuilder.DropIndex(
            name: "IX_Referrals_ReferralRunId",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "ReferralRunId",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "ReferralSummary",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "ReferralSummary",
            table: "Consults");
    }
}
