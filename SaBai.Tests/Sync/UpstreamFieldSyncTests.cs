using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SaBai.API.Data;
using SaBai.API.Domain;
using SaBai.API.Sync;
using SaBai.Tests.Support;

namespace SaBai.Tests.Sync;

/// <summary>
/// Field-level checks of the write-back (see the audit table in <c>SaBai.API/Sync/README.md</c>): each test makes data
/// through the API, runs the real writer (<see cref="UpstreamSession"/>) the way the sync worker does, and reads the rows
/// back from a database built from upstream's schema and stock trigger. Every assertion is about the rows the test made.
/// </summary>
[ClassDataSource<AppFixture>(Shared = SharedType.PerTestSession)]
[NotInParallel(UpstreamWriterDatabase.NotInParallelKey)]
public sealed class UpstreamFieldSyncTests(AppFixture fixture)
{
    // ---- Visits, registration fields -------------------------------------------------------------

    [Test]
    public async Task Visit_RegistrationRemarks_AreWritten_ChangedAndCleared()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync("Came with grandmother");

        // Act
        await world.WriteAsync(nameof(Patient), patientId);
        await world.WriteAsync(nameof(Visit), visitId);
        var written = await world.ScalarAsync<string>("SELECT registration_remarks FROM visits WHERE id = @id", ("id", int.Parse(await world.KeyAsync("visits", visitId))));
        await world.PatchPatientAsync(patientId, new { registrationRemarks = "Fever for two days" });
        await world.WriteAsync(nameof(Visit), visitId);
        var changed = await world.ScalarAsync<string>("SELECT registration_remarks FROM visits WHERE id = @id", ("id", int.Parse(await world.KeyAsync("visits", visitId))));
        await world.PatchPatientAsync(patientId, new { registrationRemarks = "  " });
        await world.WriteAsync(nameof(Visit), visitId);
        var cleared = await world.ScalarAsync<string>("SELECT registration_remarks FROM visits WHERE id = @id", ("id", int.Parse(await world.KeyAsync("visits", visitId))));

        // Assert
        await Assert.That(written).IsEqualTo("Came with grandmother");
        await Assert.That(changed).IsEqualTo("Fever for two days");
        await Assert.That(cleared).IsNull();
    }

    [Test]
    public async Task Eyesight_AcuityAfterGlasses_IsWritten_AndCleared()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync(null);
        var eyesightId = await world.CreateAsync(
            "/eyesight",
            new
            {
                visitId,
                leftEyeDegree = "6/18",
                rightEyeDegree = "6/120",
                leftEyeDegreeAfterGlasses = "6/9-3",
                rightEyeDegreeAfterGlasses = "6/6",
                lowVisionResults = new { rightEyeDegree = new { fingers = false, hand = true, light = (bool?)null } },
            }
        );

        // Act
        await world.WriteAsync(nameof(Patient), patientId);
        await world.WriteAsync(nameof(Visit), visitId);
        await world.WriteAsync(nameof(Eyesight), eyesightId);
        var key = int.Parse(await world.KeyAsync("eyesight", eyesightId));
        var written = await world.RowAsync(
            "SELECT left_eye_degree_after_glasses, right_eye_degree_after_glasses FROM eyesight WHERE id = @id",
            ("id", key)
        );
        var lowVision = await world.ScalarAsync<string>(
            "SELECT low_vision_results #>> '{rightEyeDegree,hand}' FROM eyesight WHERE id = @id",
            ("id", key)
        );
        var rightEye = await world.ScalarAsync<string>("SELECT right_eye_degree FROM eyesight WHERE id = @id", ("id", key));
        var cleared = await world.Admin.PatchAsJsonAsync($"/eyesight/{eyesightId}", new { leftEyeDegreeAfterGlasses = "" }, ApiJson.Options);
        await world.WriteAsync(nameof(Eyesight), eyesightId);
        var afterClear = await world.RowAsync(
            "SELECT left_eye_degree_after_glasses, right_eye_degree_after_glasses FROM eyesight WHERE id = @id",
            ("id", key)
        );

        // Assert
        await Assert.That(written[0]).IsEqualTo("6/9-3");
        await Assert.That(written[1]).IsEqualTo("6/6");
        // Low-vision checks (upstream #545) go to the jsonb column with upstream's camelCase keys; 6/120 keeps its value.
        await Assert.That(lowVision).IsEqualTo("true");
        await Assert.That(rightEye).IsEqualTo("6/120");
        await Assert.That(cleared.IsSuccessStatusCode).IsTrue();
        await Assert.That(afterClear[0]).IsNull();
        await Assert.That(afterClear[1]).IsEqualTo("6/6");
    }

    [Test]
    public async Task PatchPatient_RegistrationScreening_ReachesChildVitalsAndPuberty()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync(null);

        // Act: #528 writes scoliosis, pallor and puberty on the earliest visit's vitals.
        await world.PatchPatientAsync(
            patientId,
            new { scoliosis = "abnormal", pallor = true, menarche = true, menarcheAge = 11, thelarche = false }
        );
        await using var db = world.Db();
        var vitals = await db.Vitals.SingleAsync(x => x.VisitId == visitId);
        var childVitals = await db.ChildVitals.SingleAsync(x => x.VitalsId == vitals.Id);
        var puberty = await db.PubertyAssessments.SingleAsync(x => x.VitalsId == vitals.Id);
        await world.WriteAsync(nameof(Vitals), vitals.Id);
        await world.WriteAsync(nameof(ChildVitals), childVitals.Id);
        await world.WriteAsync(nameof(PubertyAssessment), puberty.Id);
        var vitalsKey = int.Parse(await world.KeyAsync("vitals", vitals.Id));

        // Assert
        var child = await world.RowAsync("SELECT scoliosis, pallor FROM child_vitals WHERE vital_id = @v", ("v", vitalsKey));
        await Assert.That(child[0]).IsEqualTo("abnormal");
        await Assert.That(child[1]).IsEqualTo(true);
        var pub = await world.RowAsync("SELECT menarche, menarche_age, thelarche, thelarche_age FROM puberty WHERE vital_id = @v", ("v", vitalsKey));
        await Assert.That(pub[0]).IsEqualTo(true);
        await Assert.That(pub[1]).IsEqualTo(11);
        await Assert.That(pub[2]).IsEqualTo(false);
        await Assert.That(pub[3]).IsNull();
    }

    // ---- Referrals ---------------------------------------------------------------------------

    [Test]
    public async Task Referral_BoothPartyMoneyRunSummaryPartner_AllReachTheReferralRow()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync(null);
        var consultId = await ClinicSetup.CreateConsultAsync(world.Admin, visitId, "referral sync");
        var staffId = await world.AdminStaffIdAsync();
        var partner = await world.CreateAsync("/referral-partners", new { name = $"Partner {world.Suffix}", remarks = "ENT" });
        var date = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30 + Random.Shared.Next(1, 300)));
        var run = await world.CreateAsync("/referral-runs", new { date, time = "09:00" });
        var referral = await world.CreateAsync(
            "/referrals",
            new
            {
                consultId,
                referredFor = $"Cardiology {world.Suffix}",
                referralSummary = "Murmur on exam",
                referralNotes = "Follow up",
                referralRunId = run,
            }
        );

        // Act
        Check(await world.Admin.PatchAsJsonAsync($"/referrals/{referral}/booth", new
        {
            id = referral,
            referredToId = partner,
            memberInChargeId = staffId,
            guardiansContacted = "Yes",
            classOfService = "ChronicManagement",
            descriptionOfService = "Echo",
            patientSummaryFromScreening = "Screening summary",
            remarksAtBooth = "Booth remark",
        }, ApiJson.Options));
        Check(await world.Admin.PatchAsJsonAsync($"/referrals/{referral}/party", new
        {
            id = referral,
            memberOnRunId = staffId,
            presentAtReferralParty = true,
            referralPartyResults = "Seen, echo normal",
            followUp = true,
            doctorsUpdated = true,
        }, ApiJson.Options));
        Check(await world.Admin.PatchAsJsonAsync($"/referrals/{referral}/money", new
        {
            id = referral,
            amountPaidUsd = 12.5m,
            amountPaidRiels = 5000,
            memberWhoPaidId = staffId,
        }, ApiJson.Options));
        Check(await world.Admin.PatchAsJsonAsync($"/referrals/{referral}/state", new { id = referral, referralState = "Completed" }, ApiJson.Options));
        await world.WriteAsync(nameof(Referral), referral);

        // Assert
        var row = await world.RowAsync(
            """
            SELECT referred_for, referral_summary, referral_notes, referral_state::text, referral_outcome, guardians_contacted::text,
                   class_of_service::text, description_of_service, patient_summary_from_screening, remarks_at_booth,
                   present_at_referral_party, follow_up, doctors_updated, amount_paid_usd, amount_paid_riels,
                   referred_to_id, referral_run_id, member_in_charge_id, member_on_run_id, member_who_paid_id
            FROM referrals WHERE referred_for = @t
            """,
            ("t", $"Cardiology {world.Suffix}")
        );
        await Assert.That(row[1]).IsEqualTo("Murmur on exam");
        await Assert.That(row[2]).IsEqualTo("Follow up");
        await Assert.That(row[3]).IsEqualTo("Completed");
        await Assert.That(row[4]).IsEqualTo("Seen, echo normal");
        await Assert.That(row[5]).IsEqualTo("Yes");
        await Assert.That(row[6]).IsEqualTo("ChronicManagement");
        await Assert.That(row[7]).IsEqualTo("Echo");
        await Assert.That(row[8]).IsEqualTo("Screening summary");
        await Assert.That(row[9]).IsEqualTo("Booth remark");
        await Assert.That(row[10]).IsEqualTo(true);
        await Assert.That(row[11]).IsEqualTo(true);
        await Assert.That(row[12]).IsEqualTo(true);
        await Assert.That(row[13]).IsEqualTo(12.5m);
        await Assert.That(row[14]).IsEqualTo(5000);
        await Assert.That(row[15]).IsEqualTo(Guid.Parse(await world.KeyAsync("referral_partners", partner)));
        await Assert.That(row[16]).IsEqualTo(int.Parse(await world.KeyAsync("referral_runs", run)));
        var user = await world.KeyAsync("users", staffId);
        await Assert.That(row[17]).IsEqualTo(Guid.Parse(user));
        await Assert.That(row[18]).IsEqualTo(Guid.Parse(user));
        await Assert.That(row[19]).IsEqualTo(Guid.Parse(user));

        var runRow = await world.RowAsync("SELECT date::text, time::text, is_accepting_new_referrals FROM referral_runs WHERE id = @id", ("id", int.Parse(await world.KeyAsync("referral_runs", run))));
        await Assert.That(runRow[0]).IsEqualTo(date.ToString("yyyy-MM-dd"));
        await Assert.That(runRow[1]).IsEqualTo("09:00:00");
        await Assert.That(runRow[2]).IsEqualTo(true);
        var partnerRow = await world.RowAsync("SELECT name, remarks, is_active FROM referral_partners WHERE id = @id", ("id", Guid.Parse(await world.KeyAsync("referral_partners", partner))));
        await Assert.That(partnerRow[1]).IsEqualTo("ENT");
        await Assert.That(partnerRow[2]).IsEqualTo(true);
    }

    // ---- Consult edits ---------------------------------------------------------------------------

    [Test]
    public async Task Consult_DiagnosisAddedUpdatedAndRemoved_FollowThroughTheirOwnRows()
    {
        // Arrange
        var world = await SetupAsync();
        var (_, visitId) = await world.RegisterChildAsync(null);
        var consultId = await ClinicSetup.CreateConsultAsync(world.Admin, visitId, $"first {world.Suffix}");
        await using var db = world.Db();
        var first = await db.Diagnoses.SingleAsync(x => x.ConsultId == consultId);

        // Act: keep the first (changed), add a second, then drop the first.
        Check(await world.Admin.PatchAsJsonAsync(
            $"/consults/{consultId}",
            new
            {
                id = consultId,
                diagnoses = new object[]
                {
                    new { id = first.Id, details = $"changed {world.Suffix}", category = "Cardiovascular" },
                    new { details = $"second {world.Suffix}", category = "Respiratory" },
                },
            },
            ApiJson.Options
        ));
        await world.WriteAsync(nameof(Consult), consultId);
        var second = await db.Diagnoses.AsNoTracking().SingleAsync(x => x.ConsultId == consultId && x.Details == $"second {world.Suffix}");
        await world.WriteAsync(nameof(Diagnosis), first.Id);
        await world.WriteAsync(nameof(Diagnosis), second.Id);
        var both = await world.RowsAsync("SELECT details, category FROM diagnosis WHERE consult_id = @c ORDER BY id", ("c", int.Parse(await world.KeyAsync("consults", consultId))));

        Check(await world.Admin.PatchAsJsonAsync(
            $"/consults/{consultId}",
            new { id = consultId, diagnoses = new object[] { new { id = second.Id, details = second.Details, category = "Respiratory" } } },
            ApiJson.Options
        ));
        await world.DeleteAsync(nameof(Diagnosis), first.Id);
        var remaining = await world.RowsAsync("SELECT details FROM diagnosis WHERE consult_id = @c", ("c", int.Parse(await world.KeyAsync("consults", consultId))));

        // Assert
        await Assert.That(both.Select(x => (string)x[0]!).ToArray()).IsEquivalentTo([$"changed {world.Suffix}", $"second {world.Suffix}"]);
        await Assert.That(both.Select(x => (string)x[1]!).ToArray()).IsEquivalentTo(["Cardiovascular", "Respiratory"]);
        await Assert.That(remaining.Select(x => (string)x[0]!).ToArray()).IsEquivalentTo([$"second {world.Suffix}"]);
    }

    // ---- Dental ----------------------------------------------------------------------------------

    [Test]
    public async Task Dental_MouthPhoto_Diagnoses_AndAttachments_FollowTheDentalRow()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync(null);
        var photo = await world.UploadAsync(patientId);
        var scan = await world.UploadAsync(patientId);
        Check(await world.Admin.PutAsJsonAsync(
            $"/visits/{visitId}/dental",
            new { chiefComplaint = "Toothache", imageFileId = photo, diagnoses = new[] { "Caries 36", "Gingivitis" } },
            ApiJson.Options
        ));
        Check(await world.Admin.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = scan }, ApiJson.Options));
        await using var db = world.Db();
        var dentalId = (await db.DentalConsults.AsNoTracking().SingleAsync(x => x.VisitId == visitId)).Id;

        // Act
        await world.WriteAsync(nameof(DentalConsult), dentalId);
        var dentalKey = int.Parse(await world.KeyAsync("dental", dentalId));
        var photoKey = int.Parse(await world.KeyAsync("files", photo));
        var scanKey = int.Parse(await world.KeyAsync("files", scan));
        var visitKey = int.Parse(await world.KeyAsync("visits", visitId));
        var written = await world.RowAsync("SELECT mouth_photo_file_id, chief_complaint FROM dental WHERE id = @d", ("d", dentalKey));
        var diagnoses = await world.RowsAsync("SELECT description FROM dental_diagnosis WHERE dental_id = @d ORDER BY id", ("d", dentalKey));
        var attachments = await world.RowsAsync("SELECT file_id FROM dental_attachments WHERE visit_id = @v", ("v", visitKey));
        var file = await world.RowAsync("SELECT patient_id, s3_key, content_type, file_name, description, is_deleted FROM files WHERE id = @f", ("f", scanKey));

        Check(await world.Admin.DeleteAsync($"/visits/{visitId}/dental/attachments/{scan}"));
        await world.WriteAsync(nameof(DentalConsult), dentalId);
        var afterRemove = await world.RowsAsync("SELECT file_id FROM dental_attachments WHERE visit_id = @v", ("v", visitKey));

        // Assert
        await Assert.That(written[0]).IsEqualTo(photoKey);
        await Assert.That(written[1]).IsEqualTo("Toothache");
        await Assert.That(diagnoses.Select(x => (string)x[0]!).ToArray()).IsEquivalentTo(["Caries 36", "Gingivitis"]);
        await Assert.That(attachments.Select(x => (int)x[0]!).ToArray()).IsEquivalentTo([scanKey]);
        await Assert.That(file[0]).IsEqualTo(int.Parse(await world.KeyAsync("patients", patientId)));
        await Assert.That(file[2]).IsEqualTo("image/png");
        await Assert.That(file[4]).IsEqualTo("dental attachment");
        await Assert.That(file[5]).IsEqualTo(false);
        await Assert.That(afterRemove.Count).IsEqualTo(0);
    }

    [Test]
    public async Task File_SoftDelete_IsWrittenAsIsDeleted()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, _) = await world.RegisterChildAsync(null);
        var fileId = await world.UploadAsync(patientId);
        await world.WriteAsync(nameof(StoredFile), fileId);

        // Act
        Check(await world.Admin.DeleteAsync($"/files/{fileId}"));
        await world.WriteAsync(nameof(StoredFile), fileId);
        var row = await world.RowAsync("SELECT is_deleted FROM files WHERE id = @f", ("f", int.Parse(await world.KeyAsync("files", fileId))));

        // Assert
        await Assert.That(row[0]).IsEqualTo(true);
    }

    [Test]
    public async Task Visit_DeletedWithItsDentalRecord_RemovesTheUpstreamDentalRow()
    {
        // Arrange
        var world = await SetupAsync();
        var (patientId, visitId) = await world.RegisterChildAsync(null);
        var photo = await world.UploadAsync(patientId);
        Check(await world.Admin.PutAsJsonAsync($"/visits/{visitId}/dental", new { chiefComplaint = "Pain", diagnoses = new[] { "Caries" } }, ApiJson.Options));
        Check(await world.Admin.PostAsJsonAsync($"/visits/{visitId}/dental/attachments", new { fileId = photo }, ApiJson.Options));
        await using var db = world.Db();
        var dentalId = (await db.DentalConsults.AsNoTracking().SingleAsync(x => x.VisitId == visitId)).Id;
        await world.WriteAsync(nameof(DentalConsult), dentalId);
        var visitKey = int.Parse(await world.KeyAsync("visits", visitId));

        // Act: SaBai deletes the visit and, by cascade, the dental record and its attachments.
        Check(await world.Admin.DeleteAsync($"/visits/{visitId}"));
        await world.DeleteAsync(nameof(Visit), visitId);

        // Assert
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM visits WHERE id = @v", ("v", visitKey))).IsEqualTo(0L);
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM dental WHERE visit_id = @v", ("v", visitKey))).IsEqualTo(0L);
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM dental_attachments WHERE visit_id = @v", ("v", visitKey))).IsEqualTo(0L);
    }

    // ---- Broadcasts ------------------------------------------------------------------------------

    [Test]
    public async Task Broadcast_Sender_BecomesTheUsersRowUpstream()
    {
        // Arrange
        var world = await SetupAsync();
        var response = await world.Admin.PostAsJsonAsync(
            "/broadcasts",
            new { title = $"Notice {world.Suffix}", body = "Clinic closes early", severity = "warning" },
            ApiJson.Options
        );
        response.EnsureSuccessStatusCode();
        var id = ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");

        // Act
        await world.WriteAsync(nameof(Broadcast), id);
        var row = await world.RowAsync(
            "SELECT b.severity::text, b.body, u.name FROM broadcasts b LEFT JOIN users u ON u.id = b.created_by WHERE b.title = @t",
            ("t", $"Notice {world.Suffix}")
        );

        // Assert
        await Assert.That(row[0]).IsEqualTo("warning");
        await Assert.That(row[1]).IsEqualTo("Clinic closes early");
        await Assert.That(row[2]).IsEqualTo("Admin");
    }

    // ---- Orders and stock ------------------------------------------------------------------------

    [Test]
    [Arguments(OrderStatus.Pending, "PENDING")]
    [Arguments(OrderStatus.Dispensed, "APPROVED")]
    [Arguments(OrderStatus.Cancelled, "CANCELLED")]
    public async Task OrderStatus_IsWrittenAsUpstreamsEnum(OrderStatus status, string label)
    {
        await Assert.That(UpstreamTables.OrderStatusLabel(status)).IsEqualTo(label);
    }

    [Test]
    public async Task Order_Pending_ReservesItsUnitsOnAReservedRow_AndTheBatchKeepsTheRest()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 4);

        // Act
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Assert
        var batch = await world.StockRowAsync(stock.StockId);
        await Assert.That(batch.Quantity).IsEqualTo(6);
        await Assert.That(batch.Status).IsEqualTo("active");
        var items = await world.OrderItemsAsync(orderId);
        await Assert.That(items.Count).IsEqualTo(1);
        await Assert.That(items[0].Quantity).IsEqualTo(4);
        await Assert.That(items[0].Status).IsEqualTo("reserved");
        await Assert.That(items[0].Location).IsEqualTo(stock.Location);
        await Assert.That(items[0].StockId).IsNotEqualTo(batch.Id);
        await Assert.That(await world.OrderStatusAsync(orderId)).IsEqualTo("PENDING");
        // Upstream's stock trigger logged the changes for the staff member who made them.
        var actor = await world.ScalarAsync<Guid>(
            "SELECT user_id FROM stock_changes WHERE stock_id = @s ORDER BY id DESC LIMIT 1",
            ("s", items[0].StockId)
        );
        await Assert.That(actor).IsEqualTo(Guid.Parse(await world.KeyAsync("users", await world.StockActorAsync(stock.StockId))));
    }

    [Test]
    public async Task Order_Dispensed_IsApproved_WithItsRowDispensed_AndTheBatchAlreadyReduced()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 4);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Act
        Check(await world.Pharmacist.PatchAsJsonAsync($"/orders/{orderId}", new { id = orderId, status = "DISPENSED" }, ApiJson.Options));
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Assert
        var batch = await world.StockRowAsync(stock.StockId);
        await Assert.That(batch.Quantity).IsEqualTo(6);
        await Assert.That(batch.Status).IsEqualTo("active");
        var items = await world.OrderItemsAsync(orderId);
        await Assert.That(items.Count).IsEqualTo(1);
        await Assert.That(items[0].Quantity).IsEqualTo(4);
        await Assert.That(items[0].Status).IsEqualTo("dispensed");
        await Assert.That(await world.OrderStatusAsync(orderId)).IsEqualTo("APPROVED");
    }

    [Test]
    public async Task Order_Cancelled_PutsItsUnitsBack_AndLeavesNothingReserved()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 3);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);
        var reservedRow = (await world.OrderItemsAsync(orderId)).Single().StockId;

        // Act
        Check(await world.Pharmacist.PatchAsJsonAsync($"/orders/{orderId}", new { id = orderId, status = "CANCELLED" }, ApiJson.Options));
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Assert
        await Assert.That((await world.StockRowAsync(stock.StockId)).Quantity).IsEqualTo(10);
        await Assert.That((await world.OrderItemsAsync(orderId)).Count).IsEqualTo(0);
        var released = await world.RowAsync("SELECT quantity, stock_status::text FROM medication_stock WHERE id = @id", ("id", reservedRow));
        await Assert.That(released[0]).IsEqualTo(0);
        await Assert.That(released[1]).IsEqualTo("active");
        await Assert.That(await world.OrderStatusAsync(orderId)).IsEqualTo("CANCELLED");
    }

    [Test]
    public async Task Order_ChangedQuantity_MovesTheReservationRow()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 2);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Act
        Check(await world.Admin.PatchAsJsonAsync($"/orders/{orderId}", new { id = orderId, quantity = 5 }, ApiJson.Options));
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Assert
        var items = await world.OrderItemsAsync(orderId);
        await Assert.That(items.Single().Quantity).IsEqualTo(5);
        await Assert.That(items.Single().Status).IsEqualTo("reserved");
        await Assert.That((await world.StockRowAsync(stock.StockId)).Quantity).IsEqualTo(5);
        await Assert.That(await world.ScalarAsync<int>("SELECT quantity FROM orders WHERE id = @o", ("o", int.Parse(await world.KeyAsync("orders", orderId))))).IsEqualTo(5);
    }

    [Test]
    public async Task Order_Deleted_RemovesTheUpstreamOrder_AndEmptiesItsReservationRow()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 2);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);
        var orderKey = int.Parse(await world.KeyAsync("orders", orderId));
        var reservedRow = (await world.OrderItemsAsync(orderId)).Single().StockId;

        // Act
        Check(await world.Admin.DeleteAsync($"/orders/{orderId}"));
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.DeleteAsync(nameof(Order), orderId);

        // Assert
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM orders WHERE id = @o", ("o", orderKey))).IsEqualTo(0L);
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM order_items WHERE order_id = @o", ("o", orderKey))).IsEqualTo(0L);
        await Assert.That(await world.ScalarAsync<int>("SELECT quantity FROM medication_stock WHERE id = @id", ("id", reservedRow))).IsEqualTo(0);
        await Assert.That((await world.StockRowAsync(stock.StockId)).Quantity).IsEqualTo(10);
    }

    [Test]
    public async Task Stock_TwoOrdersOnOneBatch_EachHasItsOwnRow_AndTheBatchKeepsWhatIsLeft()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (first, _) = await world.OrderAsync(stock, 3);
        var (second, _) = await world.OrderAsync(stock, 2);

        // Act
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), first);
        await world.WriteAsync(nameof(Order), second);

        // Assert
        await Assert.That((await world.StockRowAsync(stock.StockId)).Quantity).IsEqualTo(5);
        var one = (await world.OrderItemsAsync(first)).Single();
        var two = (await world.OrderItemsAsync(second)).Single();
        await Assert.That(one.Quantity).IsEqualTo(3);
        await Assert.That(two.Quantity).IsEqualTo(2);
        await Assert.That(one.StockId).IsNotEqualTo(two.StockId);
    }

    [Test]
    public async Task Stock_EditedWhileReserved_CarriesItsLocationToTheReservationRow()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var (orderId, _) = await world.OrderAsync(stock, 4);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await world.WriteAsync(nameof(Order), orderId);

        // Act
        Check(await world.Pharmacist.PatchAsJsonAsync($"/medication-stock/{stock.StockId}", new { id = stock.StockId, location = $"Moved {world.Suffix}" }, ApiJson.Options));
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);

        // Assert
        await Assert.That((await world.OrderItemsAsync(orderId)).Single().Location).IsEqualTo($"Moved {world.Suffix}");
        await Assert.That((await world.StockRowAsync(stock.StockId)).Location).IsEqualTo($"Moved {world.Suffix}");
    }

    [Test]
    public async Task Stock_WithNoKnownStaffMember_BypassesTheTriggerInsteadOfFailing()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(7);
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);
        await using (var db = world.Db())
        {
            await db.Set<MedicationStock>().Where(x => x.Id == stock.StockId).ExecuteUpdateAsync(x => x.SetProperty(p => p.UpdatedByUserId, (Guid?)null).SetProperty(p => p.Location, $"Nobody {world.Suffix}"));
        }

        var before = await world.ScalarAsync<long>("SELECT count(*) FROM stock_changes WHERE stock_id = @s", ("s", int.Parse(await world.KeyAsync("medication_stock", stock.StockId))));

        // Act
        await world.WriteAsync(nameof(MedicationStock), stock.StockId);

        // Assert
        await Assert.That((await world.StockRowAsync(stock.StockId)).Location).IsEqualTo($"Nobody {world.Suffix}");
        await Assert.That(await world.ScalarAsync<long>("SELECT count(*) FROM stock_changes WHERE stock_id = @s", ("s", int.Parse(await world.KeyAsync("medication_stock", stock.StockId))))).IsEqualTo(before);
    }

    [Test]
    public async Task Outbox_AnOrderAllocationQueuesItsOrder_AndTheBatchItself()
    {
        // Arrange
        var world = await SetupAsync();
        var stock = await world.StockAsync(10);
        var interceptor = new SyncOutboxInterceptor(new SyncSignal(), TimeProvider.System, enabled: true);
        var (orderId, _) = await world.OrderAsync(stock, 1, interceptor);

        // Act
        await using var db = world.Db();
        var queued = await db.Set<SyncOutboxEntry>().Where(x => x.EntityId == orderId || x.EntityId == stock.StockId).ToListAsync();
        await db.Set<SyncOutboxEntry>().Where(x => x.EntityId == orderId || x.EntityId == stock.StockId).ExecuteDeleteAsync();

        // Assert
        await Assert.That(queued.Select(x => x.EntityType).Distinct().ToArray()).IsEquivalentTo([nameof(Order), nameof(MedicationStock)]);
    }

    // ---- Support -----------------------------------------------------------------------------

    private static void Check(HttpResponseMessage response)
    {
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"{response.RequestMessage?.Method} {response.RequestMessage?.RequestUri} answered {(int)response.StatusCode}: {response.Content.ReadAsStringAsync().GetAwaiter().GetResult()}");
        }
    }

    private sealed record StockSetup(Guid IngredientId, Guid BrandId, Guid StockId, string Location);

    private sealed record StockRow(int Id, int Quantity, string Status, string Location);

    private sealed record ItemRow(int StockId, int Quantity, string Status, string Location);

    private async Task<World> SetupAsync()
    {
        var admin = fixture.CreateApiClient();
        await admin.LoginAsync();
        var pharmacist = fixture.CreateApiClient();
        await pharmacist.LoginAsync(ClinicApi.PharmacistEmail);
        var upstream = await UpstreamWriterDatabase.ConnectionStringAsync(fixture);
        return new World(admin, pharmacist, (await fixture.App.GetConnectionStringAsync("sabai"))!, upstream);
    }

    private sealed class World(HttpClient admin, HttpClient pharmacist, string saBai, string upstream)
    {
        private Guid _villageId;
        private Guid _consultId;

        public HttpClient Admin { get; } = admin;

        public HttpClient Pharmacist { get; } = pharmacist;

        public string Suffix { get; } = ClinicSetup.Suffix();

        public AppDbContext Db(params Microsoft.EntityFrameworkCore.Diagnostics.IInterceptor[] interceptors) =>
            new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(saBai).AddInterceptors(interceptors).Options);

        /// <summary>A patient of 11, so that the registration screening fields are kept, registered through the API.</summary>
        public async Task<(Guid PatientId, Guid VisitId)> RegisterChildAsync(string? remarks)
        {
            _villageId = await ClinicSetup.CreateVillageAsync(Admin, $"F{Suffix.ToUpperInvariant()}");
            var response = await Admin.PostAsJsonAsync(
                "/patients",
                new
                {
                    name = $"Field sync {Suffix}",
                    gender = "female",
                    dateOfBirth = new DateTimeOffset(DateTime.UtcNow.Year - 11, 3, 4, 0, 0, 0, TimeSpan.Zero),
                    drugAllergy = "None",
                    hasPoorCard = false,
                    hasBS2Card = false,
                    hasSabaiCard = false,
                    villageCodeId = _villageId,
                    registrationRemarks = remarks,
                },
                ApiJson.Options
            );
            Check(response);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
            return (ClinicSetup.ReadGuid(body, "id"), ClinicSetup.ReadGuid(body, "visitId"));
        }

        public async Task PatchPatientAsync(Guid patientId, object body)
        {
            var json = JsonSerializer.SerializeToElement(body, ApiJson.Options);
            var merged = new Dictionary<string, JsonElement> { ["id"] = JsonSerializer.SerializeToElement(patientId) };
            foreach (var property in json.EnumerateObject())
            {
                merged[property.Name] = property.Value;
            }

            Check(await Admin.PatchAsJsonAsync($"/patients/{patientId}", merged, ApiJson.Options));
        }

        public async Task<Guid> CreateAsync(string url, object body)
        {
            var response = await Admin.PostAsJsonAsync(url, body, ApiJson.Options);
            Check(response);
            return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        }

        public async Task<Guid> UploadAsync(Guid patientId)
        {
            using var content = new MultipartFormDataContent();
            content.Add(new StringContent(patientId.ToString()), "patientId");
            var bytes = new ByteArrayContent([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
            bytes.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            content.Add(bytes, "files", $"sync-{ClinicSetup.Suffix()}.png");
            content.Add(new StringContent("dental attachment"), "descriptions");
            var response = await Admin.PostAsync("/files", content);
            Check(response);
            var created = await response.Content.ReadFromJsonAsync<List<JsonElement>>(ApiJson.Options);
            return created![0].GetProperty("id").GetGuid();
        }

        public async Task<Guid> AdminStaffIdAsync()
        {
            await using var db = Db();
            return await db.Set<StaffUser>().Where(x => x.NormalizedEmail == ClinicApi.AdminEmail.ToUpperInvariant()).Select(x => x.Id).SingleAsync();
        }

        // ---- Pharmacy ----

        public async Task<StockSetup> StockAsync(int quantity)
        {
            var ingredient = await PostAsync(Pharmacist, "/medication-ingredients", new { name = $"Sync ingredient {Suffix}", unitOfMeasurement = "tablets", fallBelow = 1 });
            var brand = await PostAsync(Pharmacist, "/medication-brands", new { name = $"Sync brand {Suffix}", activeIngredientId = ingredient, remarks = "" });
            var location = $"Shelf {Suffix}";
            var stock = await PostAsync(
                Pharmacist,
                "/medication-stock",
                new { medicationBrandId = brand, quantity, expiry = DateTimeOffset.UtcNow.AddYears(1), location, stockStatus = "active" }
            );
            return new StockSetup(ingredient, brand, stock, location);
        }

        public async Task<(Guid OrderId, Guid ConsultId)> OrderAsync(StockSetup stock, int quantity, params Microsoft.EntityFrameworkCore.Diagnostics.IInterceptor[] interceptors)
        {
            if (_consultId == Guid.Empty)
            {
                var (_, visitId) = await RegisterChildAsync(null);
                _consultId = await ClinicSetup.CreateConsultAsync(Admin, visitId, "order sync");
            }

            if (interceptors.Length > 0)
            {
                // Placed through the real lifecycle with the real interceptor, not through the API (sync is off there).
                await using var db = Db(interceptors);
                var order = new Order
                {
                    ConsultId = _consultId,
                    MedicationActiveIngredientId = stock.IngredientId,
                    DosageInstructions = "twice daily",
                    Quantity = quantity,
                };
                await OrderLifecycle.RunAsync(db, ct => OrderLifecycle.PlaceAsync(db, order, ct), CancellationToken.None);
                return (order.Id, _consultId);
            }

            var id = await PostAsync(Admin, "/orders", new { consultId = _consultId, medicationActiveIngredientId = stock.IngredientId, quantity, dosageInstructions = "twice daily" });
            return (id, _consultId);
        }

        private static async Task<Guid> PostAsync(HttpClient client, string url, object body)
        {
            var response = await client.PostAsJsonAsync(url, body, ApiJson.Options);
            Check(response);
            return ClinicSetup.ReadGuid(await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options), "id");
        }

        public async Task<Guid> StockActorAsync(Guid stockId)
        {
            await using var db = Db();
            return (await db.Set<MedicationStock>().AsNoTracking().SingleAsync(x => x.Id == stockId)).UpdatedByUserId!.Value;
        }

        public async Task<StockRow> StockRowAsync(Guid stockId)
        {
            var key = int.Parse(await KeyAsync("medication_stock", stockId));
            var row = await RowAsync("SELECT id, quantity, stock_status::text, location FROM medication_stock WHERE id = @id", ("id", key));
            return new StockRow((int)row[0]!, (int)row[1]!, (string)row[2]!, (string)row[3]!);
        }

        public async Task<List<ItemRow>> OrderItemsAsync(Guid orderId)
        {
            var rows = await RowsAsync(
                "SELECT s.id, s.quantity, s.stock_status::text, s.location FROM order_items i JOIN medication_stock s ON s.id = i.stock_id WHERE i.order_id = @o ORDER BY s.id",
                ("o", int.Parse(await KeyAsync("orders", orderId)))
            );
            return [.. rows.Select(r => new ItemRow((int)r[0]!, (int)r[1]!, (string)r[2]!, (string)r[3]!))];
        }

        public async Task<string?> OrderStatusAsync(Guid orderId) =>
            await ScalarAsync<string>("SELECT status::text FROM orders WHERE id = @o", ("o", int.Parse(await KeyAsync("orders", orderId))));

        // ---- The writer and upstream ----

        public async Task WriteAsync(string entityType, Guid id)
        {
            await using var db = Db();
            await using var connection = new NpgsqlConnection(upstream);
            await connection.OpenAsync();
            await using var transaction = await connection.BeginTransactionAsync();
            await new UpstreamSession(db, connection, transaction).UpsertAsync(UpstreamTables.ByEntityType[entityType], id);
            await transaction.CommitAsync();
        }

        public async Task DeleteAsync(string entityType, Guid id)
        {
            await using var db = Db();
            await using var connection = new NpgsqlConnection(upstream);
            await connection.OpenAsync();
            await using var transaction = await connection.BeginTransactionAsync();
            await new UpstreamSession(db, connection, transaction).DeleteAsync(UpstreamTables.ByEntityType[entityType], id);
            await transaction.CommitAsync();
        }

        /// <summary>The upstream key the writer remembered for a row made in SaBai.</summary>
        public async Task<string> KeyAsync(string table, Guid local)
        {
            await using var db = Db();
            return await db.Set<SyncIdMap>().Where(x => x.UpstreamTable == table && x.LocalId == local).Select(x => x.UpstreamId).SingleAsync();
        }

        public async Task<List<object?[]>> RowsAsync(string sql, params (string Name, object Value)[] parameters)
        {
            await using var connection = new NpgsqlConnection(upstream);
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand(sql, connection);
            foreach (var (name, value) in parameters)
            {
                command.Parameters.AddWithValue(name, value);
            }

            await using var reader = await command.ExecuteReaderAsync();
            var rows = new List<object?[]>();
            while (await reader.ReadAsync())
            {
                var row = new object?[reader.FieldCount];
                for (var i = 0; i < row.Length; i++)
                {
                    row[i] = reader.IsDBNull(i) ? null : reader.GetValue(i);
                }

                rows.Add(row);
            }

            return rows;
        }

        public async Task<object?[]> RowAsync(string sql, params (string Name, object Value)[] parameters) =>
            (await RowsAsync(sql, parameters)).Single();

        public async Task<T?> ScalarAsync<T>(string sql, params (string Name, object Value)[] parameters)
        {
            var rows = await RowsAsync(sql, parameters);
            return rows.Count == 0 || rows[0][0] is null ? default : (T)rows[0][0]!;
        }
    }
}
