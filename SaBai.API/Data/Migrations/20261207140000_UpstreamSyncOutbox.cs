using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using SaBai.API.Data;

#nullable disable

namespace SaBai.API.Migrations;

/// <summary>The outbox and key map behind the write-back to the legacy Supabase database (<c>SaBai.API/Sync</c>).</summary>
[DbContext(typeof(AppDbContext))]
[Migration("20261207140000_UpstreamSyncOutbox")]
public partial class UpstreamSyncOutbox : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "SyncIdMap",
            columns: table => new
            {
                UpstreamTable = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                LocalId = table.Column<Guid>(type: "uuid", nullable: false),
                UpstreamId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_SyncIdMap", x => new { x.UpstreamTable, x.LocalId });
            });

        migrationBuilder.CreateTable(
            name: "SyncOutbox",
            columns: table => new
            {
                Seq = table.Column<long>(type: "bigint", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                EntityType = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                EntityId = table.Column<Guid>(type: "uuid", nullable: false),
                IsDelete = table.Column<bool>(type: "boolean", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                Attempts = table.Column<int>(type: "integer", nullable: false),
                NextAttemptAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                LastError = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_SyncOutbox", x => x.Seq);
            });

        migrationBuilder.CreateIndex(
            name: "IX_SyncIdMap_UpstreamTable_UpstreamId",
            table: "SyncIdMap",
            columns: new[] { "UpstreamTable", "UpstreamId" });

        migrationBuilder.CreateIndex(
            name: "IX_SyncOutbox_NextAttemptAt",
            table: "SyncOutbox",
            column: "NextAttemptAt");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "SyncIdMap");

        migrationBuilder.DropTable(name: "SyncOutbox");
    }
}
