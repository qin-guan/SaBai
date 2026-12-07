using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class VisitRegistrationRemarks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "RegistrationRemarks",
            table: "Visits",
            type: "text",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "RegistrationRemarks",
            table: "Visits");
    }
}
