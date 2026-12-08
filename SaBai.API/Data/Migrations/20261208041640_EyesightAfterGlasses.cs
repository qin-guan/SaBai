using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class EyesightAfterGlasses : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "LeftEyeDegreeAfterGlasses",
            table: "Eyesights",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "RightEyeDegreeAfterGlasses",
            table: "Eyesights",
            type: "text",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "LeftEyeDegreeAfterGlasses",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeDegreeAfterGlasses",
            table: "Eyesights");
    }
}
