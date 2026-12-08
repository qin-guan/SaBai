using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
public partial class LowVisionAndDailyBrushing : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "LowVisionResults",
            table: "Eyesights",
            type: "jsonb",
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
            name: "LowVisionResults",
            table: "Eyesights");
    }
}
