using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class LowVisionChecksAndDailyBrushing : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "LeftEyeAfterGlassesCountsFingers",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "LeftEyeAfterGlassesPerceivesLight",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "LeftEyeAfterGlassesSeesHandMovement",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "LeftEyeCountsFingers",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "LeftEyePerceivesLight",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "LeftEyeSeesHandMovement",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyeAfterGlassesCountsFingers",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyeAfterGlassesPerceivesLight",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyeAfterGlassesSeesHandMovement",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyeCountsFingers",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyePerceivesLight",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "RightEyeSeesHandMovement",
            table: "Eyesights",
            type: "boolean",
            nullable: true);

        // Upstream #539 (migration 0045): brushing frequency is now per day; stored options move the way upstream's did.
        migrationBuilder.Sql(
            """
            UPDATE "DentalConsults" SET "BrushingFrequency" = CASE "BrushingFrequency"
                WHEN 'ThreeOrMore' THEN 'MoreThanTwiceADay'
                WHEN 'Once' THEN 'OnceADay'
                WHEN 'Twice' THEN 'OnceADay'
                WHEN 'Occasionally' THEN 'LessThanOnceADay'
                ELSE "BrushingFrequency"
            END
            WHERE "BrushingFrequency" IN ('ThreeOrMore', 'Once', 'Twice', 'Occasionally');
            """
        );
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "LeftEyeAfterGlassesCountsFingers",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "LeftEyeAfterGlassesPerceivesLight",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "LeftEyeAfterGlassesSeesHandMovement",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "LeftEyeCountsFingers",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "LeftEyePerceivesLight",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "LeftEyeSeesHandMovement",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeAfterGlassesCountsFingers",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeAfterGlassesPerceivesLight",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeAfterGlassesSeesHandMovement",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeCountsFingers",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyePerceivesLight",
            table: "Eyesights");

        migrationBuilder.DropColumn(
            name: "RightEyeSeesHandMovement",
            table: "Eyesights");
    }
}
