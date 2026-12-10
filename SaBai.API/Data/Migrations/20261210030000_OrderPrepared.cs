using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SaBai.API.Data;

#nullable disable

namespace SaBai.API.Migrations;

/// <inheritdoc />
[DbContext(typeof(AppDbContext))]
[Migration("20261210030000_OrderPrepared")]
public partial class _20261210030000_OrderPrepared : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "PreparedAt",
            table: "Orders",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "PreparedById",
            table: "Orders",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Orders_PreparedById",
            table: "Orders",
            column: "PreparedById");

        migrationBuilder.AddForeignKey(
            name: "FK_Orders_StaffUsers_PreparedById",
            table: "Orders",
            column: "PreparedById",
            principalTable: "StaffUsers",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Orders_StaffUsers_PreparedById",
            table: "Orders");

        migrationBuilder.DropIndex(
            name: "IX_Orders_PreparedById",
            table: "Orders");

        migrationBuilder.DropColumn(
            name: "PreparedAt",
            table: "Orders");

        migrationBuilder.DropColumn(
            name: "PreparedById",
            table: "Orders");
    }
}
