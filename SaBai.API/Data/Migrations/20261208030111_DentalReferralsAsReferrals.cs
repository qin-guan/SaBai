using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <summary>
/// Dental referrals become ordinary referrals (Kind = Dental): the referral columns of DentalConsults are
/// dropped without copying them (the owner decided there is no data to keep; the importer recreates them
/// from upstream), Referrals gain Kind, VisitId, DentalConsultId, Priority and RecommendedFacility, and
/// ConsultId becomes nullable. Existing referrals are Medical, with the visit of their consult.
/// </summary>
public partial class DentalReferralsAsReferrals : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "RecommendedFacility",
            table: "DentalConsults");

        migrationBuilder.DropColumn(
            name: "ReferralNotes",
            table: "DentalConsults");

        migrationBuilder.DropColumn(
            name: "ReferralPriority",
            table: "DentalConsults");

        migrationBuilder.DropColumn(
            name: "ReferredFor",
            table: "DentalConsults");

        migrationBuilder.AlterColumn<Guid>(
            name: "ConsultId",
            table: "Referrals",
            type: "uuid",
            nullable: true,
            oldClrType: typeof(Guid),
            oldType: "uuid");

        migrationBuilder.AddColumn<Guid>(
            name: "DentalConsultId",
            table: "Referrals",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Kind",
            table: "Referrals",
            type: "character varying(32)",
            maxLength: 32,
            nullable: true);

        migrationBuilder.Sql("UPDATE \"Referrals\" SET \"Kind\" = 'Medical'");

        migrationBuilder.AlterColumn<string>(
            name: "Kind",
            table: "Referrals",
            type: "character varying(32)",
            maxLength: 32,
            nullable: false,
            oldClrType: typeof(string),
            oldType: "character varying(32)",
            oldMaxLength: 32,
            oldNullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Priority",
            table: "Referrals",
            type: "character varying(32)",
            maxLength: 32,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "RecommendedFacility",
            table: "Referrals",
            type: "character varying(255)",
            maxLength: 255,
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "VisitId",
            table: "Referrals",
            type: "uuid",
            nullable: true);

        // Every existing referral is a medical one: its visit is its consult's visit.
        migrationBuilder.Sql(
            "UPDATE \"Referrals\" r SET \"VisitId\" = c.\"VisitId\" FROM \"Consults\" c WHERE c.\"Id\" = r.\"ConsultId\"");

        migrationBuilder.AlterColumn<Guid>(
            name: "VisitId",
            table: "Referrals",
            type: "uuid",
            nullable: false,
            oldClrType: typeof(Guid),
            oldType: "uuid",
            oldNullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Referrals_DentalConsultId",
            table: "Referrals",
            column: "DentalConsultId");

        migrationBuilder.CreateIndex(
            name: "IX_Referrals_VisitId",
            table: "Referrals",
            column: "VisitId");

        migrationBuilder.AddCheckConstraint(
            name: "ck_referrals_kind_parent",
            table: "Referrals",
            sql: "(\"Kind\" = 'Medical' AND \"ConsultId\" IS NOT NULL AND \"DentalConsultId\" IS NULL) OR (\"Kind\" = 'Dental' AND \"DentalConsultId\" IS NOT NULL AND \"ConsultId\" IS NULL)");

        migrationBuilder.AddForeignKey(
            name: "FK_Referrals_DentalConsults_DentalConsultId",
            table: "Referrals",
            column: "DentalConsultId",
            principalTable: "DentalConsults",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "FK_Referrals_Visits_VisitId",
            table: "Referrals",
            column: "VisitId",
            principalTable: "Visits",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Referrals_DentalConsults_DentalConsultId",
            table: "Referrals");

        migrationBuilder.DropForeignKey(
            name: "FK_Referrals_Visits_VisitId",
            table: "Referrals");

        migrationBuilder.DropIndex(
            name: "IX_Referrals_DentalConsultId",
            table: "Referrals");

        migrationBuilder.DropIndex(
            name: "IX_Referrals_VisitId",
            table: "Referrals");

        migrationBuilder.DropCheckConstraint(
            name: "ck_referrals_kind_parent",
            table: "Referrals");

        // Dental referrals have no place in the old schema.
        migrationBuilder.Sql("DELETE FROM \"Referrals\" WHERE \"Kind\" = 'Dental'");

        migrationBuilder.DropColumn(
            name: "DentalConsultId",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "Kind",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "Priority",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "RecommendedFacility",
            table: "Referrals");

        migrationBuilder.DropColumn(
            name: "VisitId",
            table: "Referrals");

        migrationBuilder.AlterColumn<Guid>(
            name: "ConsultId",
            table: "Referrals",
            type: "uuid",
            nullable: false,
            defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
            oldClrType: typeof(Guid),
            oldType: "uuid",
            oldNullable: true);

        migrationBuilder.AddColumn<string>(
            name: "RecommendedFacility",
            table: "DentalConsults",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReferralNotes",
            table: "DentalConsults",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReferralPriority",
            table: "DentalConsults",
            type: "character varying(32)",
            maxLength: 32,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "ReferredFor",
            table: "DentalConsults",
            type: "character varying(32)",
            maxLength: 32,
            nullable: true);
    }
}
