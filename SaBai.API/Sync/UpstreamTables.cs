using System.Reflection;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using SaBai.API.Data;
using SaBai.API.Domain;

namespace SaBai.API.Sync;

/// <summary>A column value for the upstream row, with the Postgres type to cast it to when it is an enum.</summary>
public readonly record struct UpValue(object? Value, string? Cast = null);

/// <summary>The columns of one upstream row, without its key.</summary>
public sealed class UpRow : Dictionary<string, UpValue>
{
    public UpRow Set(string column, object? value, string? cast = null)
    {
        this[column] = new UpValue(value, cast);
        return this;
    }
}

public enum UpstreamKeyKind
{
    /// <summary>Serial integer: the sync allocates the id from the upstream sequence before the first write.</summary>
    Int,

    /// <summary>UUID (<c>referral_partners</c>), allocated by the sync.</summary>
    Uuid,
}

/// <summary>How one SaBai entity type is written to its upstream table.</summary>
public sealed class SyncTable
{
    public required string EntityType { get; init; }

    public required string Table { get; init; }

    public UpstreamKeyKind Key { get; init; } = UpstreamKeyKind.Int;

    public required Func<AppDbContext, Guid, CancellationToken, Task<object?>> Load { get; init; }

    public required Func<object, UpstreamSession, Task<UpRow>> Map { get; init; }

    /// <summary>The id to try first for a new row (patients keep their card number), if it is free upstream.</summary>
    public Func<object, int?>? PreferredId { get; init; }

    /// <summary>Writes the rows that hang off the main row (join tables, child lists), after it.</summary>
    public Func<object, UpstreamSession, string, Task>? After { get; init; }

    /// <summary>Removes rows that hang off the main row before it is deleted.</summary>
    public Func<UpstreamSession, string, Task>? BeforeDelete { get; init; }
}

/// <summary>
/// The tables that are written back, by entity type, and the mapping of each from the SaBai
/// model onto upstream's Drizzle schema: the reverse of <c>SaBai.Import</c>'s <c>UpstreamMapper</c>.
/// </summary>
/// <remarks>
/// Not written back: staff accounts (upstream's <c>users</c> are tied to Supabase Auth; a row is
/// only created there when a synced row needs one), stock change history (upstream's own trigger
/// logs those, for the user <see cref="UpstreamSession.ActAsAsync"/> sets), and everything SaBai added
/// (audit log, tags, consents, push subscriptions, faces). The field-by-field audit is in README.md.
/// </remarks>
public static class UpstreamTables
{
    public const string Users = "users";

    public static readonly IReadOnlyDictionary<string, SyncTable> ByEntityType = Build()
        .ToDictionary(x => x.EntityType);

    public static readonly IReadOnlyDictionary<string, SyncTable> ByTable = ByEntityType
        .Values.ToDictionary(x => x.Table);

    public static bool IsSynced(Type clrType) => ByEntityType.ContainsKey(clrType.Name);

    private static SyncTable Entity<T>(
        string table,
        Func<T, UpstreamSession, Task<UpRow>> map,
        UpstreamKeyKind key = UpstreamKeyKind.Int,
        Func<IQueryable<T>, IQueryable<T>>? include = null,
        Func<T, int?>? preferredId = null,
        Func<T, UpstreamSession, string, Task>? after = null,
        Func<UpstreamSession, string, Task>? beforeDelete = null
    )
        where T : class =>
        new()
        {
            EntityType = typeof(T).Name,
            Table = table,
            Key = key,
            Load = async (db, id, ct) =>
            {
                var query = db.Set<T>().IgnoreQueryFilters().AsNoTracking();
                if (include is not null)
                {
                    query = include(query);
                }

                return await query.FirstOrDefaultAsync(x => EF.Property<Guid>(x, "Id") == id, ct);
            },
            Map = (entity, session) => map((T)entity, session),
            PreferredId = preferredId is null ? null : entity => preferredId((T)entity),
            After = after is null ? null : (entity, session, id) => after((T)entity, session, id),
            BeforeDelete = beforeDelete,
        };

    private static IEnumerable<SyncTable> Build()
    {
        yield return Entity<VillageCode>(
            "village_codes",
            (x, s) =>
                Task.FromResult(
                    new UpRow()
                        .Set("code", x.Code)
                        .Set("name", x.Name)
                        .Set("color_hex", x.ColorHex)
                        .Set("is_visible", x.IsVisible)
                        .Set("created_at", Ts(x.CreatedAt))
                        .Set("updated_at", Ts(x.UpdatedAt))
                )
        );

        yield return Entity<Patient>(
            "patients",
            (x, s) =>
                Task.FromResult(
                    new UpRow()
                        .Set("name", x.Name)
                        .Set("identification_number", x.IdentificationNumber)
                        .Set("contact_no", x.ContactNo)
                        .Set("gender", Label(x.Gender), "public.gender")
                        .Set("drug_allergy", x.DrugAllergy)
                        .Set("date_of_birth", Tz(x.DateOfBirth))
                        .Set("has_poor_card", x.HasPoorCard)
                        .Set("has_bs2_card", x.HasBS2Card)
                        .Set("has_sabai_card", x.HasSabaiCard)
                        // Upstream keeps a Cloudinary public id here and requires a value. A photo taken in
                        // SaBai is an object key in RustFS, which upstream cannot show; it is kept so the
                        // photo is not lost, and the column is empty when there is none.
                        .Set("patient_image_public_id", x.PhotoStoredFileName ?? "")
                        .Set("rekognition_face_id", x.LatestFaceId)
                ),
            preferredId: x => x.Number > 0 ? x.Number : null
        );

        yield return Entity<Visit>(
            "visits",
            async (x, s) =>
                new UpRow()
                    .Set("date", Tz(x.Date))
                    .Set("patient_id", await s.IdAsync("patients", x.PatientId))
                    .Set("village_code_id", await s.IdAsync("village_codes", x.VillageCodeId))
                    .Set("registration_remarks", x.RegistrationRemarks),
            // SaBai removes a visit's vitals, eyesight and dental record with it (cascade). Upstream cascades
            // vitals and eyesight but not the dental row, which would block the visit's delete.
            beforeDelete: async (s, id) =>
            {
                var visit = int.Parse(id);
                await s.ExecuteAsync(
                    "DELETE FROM public.dental_diagnosis WHERE dental_id IN (SELECT id FROM public.dental WHERE visit_id = @v)",
                    ("v", visit)
                );
                await s.ExecuteAsync("DELETE FROM public.dental_attachments WHERE visit_id = @v", ("v", visit));
                if (await s.HasColumnAsync("referrals", "dental_id"))
                {
                    // Since migration 0046 an issued dental referral's row points at the dental row and blocks its delete.
                    await s.ExecuteAsync(
                        "DELETE FROM public.referrals WHERE dental_id IN (SELECT id FROM public.dental WHERE visit_id = @v)",
                        ("v", visit)
                    );
                }

                await s.ExecuteAsync("DELETE FROM public.dental WHERE visit_id = @v", ("v", visit));
            }
        );

        yield return Entity<Vitals>(
            "vitals",
            async (x, s) =>
                new UpRow()
                    .Set("visit_id", await s.IdAsync("visits", x.VisitId))
                    .Set("height", x.Height)
                    .Set("weight", x.Weight)
                    .Set("temperature", x.Temperature)
                    .Set("systolic", x.Systolic)
                    .Set("diastolic", x.Diastolic)
                    .Set("heart_rate", x.HeartRate)
                    .Set("hemocue_count", x.HemocueCount)
                    .Set("diabetes_mellitus", x.DiabetesMellitus)
                    .Set("urine_test", x.UrineTest)
                    .Set("blood_glucose_non_fasting", x.BloodGlucoseNonFasting)
                    .Set("blood_glucose_fasting", x.BloodGlucoseFasting)
                    .Set("hba1c", x.Hba1c)
                    .Set("others", x.Others)
        );

        yield return Entity<PubertyAssessment>(
            "puberty",
            async (x, s) =>
                new UpRow()
                    .Set("vital_id", await s.IdAsync("vitals", x.VitalsId))
                    .Set("pubarche", x.Pubarche)
                    .Set("pubarche_age", x.PubarcheAge)
                    .Set("thelarche", x.Thelarche)
                    .Set("thelarche_age", x.ThelarcheAge)
                    .Set("menarche", x.Menarche)
                    .Set("menarche_age", x.MenarcheAge)
                    .Set("voice_change", x.VoiceChange)
                    .Set("voice_change_age", x.VoiceChangeAge)
                    .Set("testicular_growth", x.TesticularGrowth)
                    .Set("testicular_growth_age", x.TesticularGrowthAge)
                    .Set("additional_notes", x.AdditionalNotes)
        );

        yield return Entity<ChildVitals>(
            "child_vitals",
            async (x, s) =>
                new UpRow()
                    .Set("vital_id", await s.IdAsync("vitals", x.VitalsId))
                    .Set("gross_motor", x.GrossMotor)
                    .Set("red_reflex", x.RedReflex)
                    .Set("scoliosis", x.Scoliosis)
                    .Set("pallor", x.Pallor)
                    .Set("oral_cavity", x.OralCavity)
                    .Set("heart", x.Heart)
                    .Set("abdomen", x.Abdomen)
                    .Set("lungs", x.Lungs)
                    .Set("hernial_orifices", x.HernialOrifices)
        );

        yield return Entity<Eyesight>(
            "eyesight",
            async (x, s) =>
                new UpRow()
                    .Set("visit_id", await s.IdAsync("visits", x.VisitId))
                    .Set("left_eye_degree", x.LeftEyeDegree)
                    .Set("right_eye_degree", x.RightEyeDegree)
                    .Set("left_eye_pinhole", x.LeftEyePinhole)
                    .Set("right_eye_pinhole", x.RightEyePinhole)
                    .Set("left_astigmatism", x.LeftAstigmatism)
                    .Set("right_astigmatism", x.RightAstigmatism)
                    .Set("comments", x.Comments)
                    .Set("left_prescribed_glasses_degree", x.LeftPrescribedGlassesDegree)
                    .Set("right_prescribed_glasses_degree", x.RightPrescribedGlassesDegree)
                    .Set("left_eye_degree_after_glasses", x.LeftEyeDegreeAfterGlasses)
                    .Set("right_eye_degree_after_glasses", x.RightEyeDegreeAfterGlasses)
                    .Set(
                        "low_vision_results",
                        x.LowVisionResults is { IsEmpty: false } lowVision
                            ? System.Text.Json.JsonSerializer.Serialize(lowVision, System.Text.Json.JsonSerializerOptions.Web)
                            : null,
                        "jsonb"
                    )
        );

        yield return Entity<Consult>(
            "consults",
            async (x, s) =>
                new UpRow()
                    .Set("date", Tz(x.Date))
                    .Set("past_medical_history", x.PastMedicalHistory)
                    .Set("consultation", x.Consultation)
                    .Set("treatment_plan", x.TreatmentPlan)
                    .Set("remarks", x.Remarks)
                    .Set("doctor_id", await s.UuidAsync(Users, x.DoctorId))
                    .Set("visit_id", await s.IdAsync("visits", x.VisitId))
        );

        yield return Entity<Diagnosis>(
            "diagnosis",
            async (x, s) =>
                new UpRow()
                    .Set("details", x.Details)
                    .Set("category", x.Category is { } c ? Trunc(Label(c)) : null)
                    .Set("consult_id", await s.IdAsync("consults", x.ConsultId))
        );

        yield return Entity<ReferralPartner>(
            "referral_partners",
            (x, s) =>
                Task.FromResult(
                    new UpRow()
                        .Set("name", Trunc(x.Name))
                        .Set("remarks", x.Remarks)
                        .Set("is_active", x.IsActive)
                        .Set("created_at", Ts(x.CreatedAt))
                        .Set("updated_at", Ts(x.UpdatedAt))
                ),
            key: UpstreamKeyKind.Uuid
        );

        yield return Entity<ReferralRun>(
            "referral_runs",
            (x, s) =>
                Task.FromResult(
                    new UpRow()
                        .Set("date", x.Date)
                        .Set("time", x.Time)
                        .Set("is_accepting_new_referrals", x.IsAcceptingNewReferrals)
                        .Set("created_at", Ts(x.CreatedAt))
                        .Set("updated_at", Ts(x.UpdatedAt))
                )
        );

        // Medical referrals only. A dental referral is written onto the referral columns of its dental row
        // (see MapDentalAsync), and since upstream's migration 0046 its workflow onto the referrals row upstream's
        // trigger makes from them (the dental table's After), so a Dental-kind row never reaches this table.
        yield return Entity<Referral>(
            "referrals",
            async (x, s) =>
                await ReferralWorkflowAsync(
                    x,
                    s,
                    new UpRow()
                        .Set("referred_for", x.ReferredFor)
                        .Set("referral_summary", x.ReferralSummary is null ? null : Trunc(x.ReferralSummary))
                        .Set("referral_notes", x.ReferralNotes)
                        .Set("consult_id", await s.IdAsync("consults", x.ConsultId!.Value))
                ),
            include: q => q.Where(x => x.Kind == ReferralKind.Medical)
        );

        yield return Entity<StoredFile>(
            "files",
            async (x, s) =>
                new UpRow()
                    .Set("patient_id", await s.IdAsync("patients", x.PatientId))
                    .Set("s3_key", x.StoredFileName)
                    .Set("content_type", ContentTypeOf(x.FileName))
                    .Set("file_name", x.FileName)
                    .Set("description", x.Description)
                    .Set("is_deleted", x.IsDeleted)
                    .Set("created_at", Ts(x.CreatedAt))
        );

        yield return Entity<DentalConsult>(
            "dental",
            async (x, s) => await MapDentalAsync(x, s),
            include: q => q.Include(x => x.Attachments).Include(x => x.Referrals),
            after: async (x, s, id) =>
            {
                var dentalId = int.Parse(id);
                var visitId = await s.IdAsync("visits", x.VisitId);
                await s.ExecuteAsync("DELETE FROM public.dental_diagnosis WHERE dental_id = @d", ("d", dentalId));
                foreach (var diagnosis in x.Diagnoses.Where(d => !string.IsNullOrWhiteSpace(d)))
                {
                    await s.ExecuteAsync(
                        "INSERT INTO public.dental_diagnosis (dental_id, description) VALUES (@d, @t)",
                        ("d", dentalId),
                        ("t", diagnosis.Trim())
                    );
                }

                await s.ExecuteAsync("DELETE FROM public.dental_attachments WHERE visit_id = @v", ("v", visitId));
                foreach (var fileId in x.Attachments.Select(a => a.FileId).Distinct())
                {
                    await s.ExecuteAsync(
                        "INSERT INTO public.dental_attachments (visit_id, file_id) VALUES (@v, @f)",
                        ("v", visitId),
                        ("f", await s.IdAsync("files", fileId))
                    );
                }

                await WriteDentalReferralWorkflowAsync(x, s, dentalId);
            },
            beforeDelete: async (s, id) =>
            {
                var dentalId = int.Parse(id);
                // The attachments belong to the visit upstream (their key is visit + file), but to the dental
                // record here, where they go with it.
                await s.ExecuteAsync(
                    "DELETE FROM public.dental_attachments WHERE visit_id = (SELECT visit_id FROM public.dental WHERE id = @d)",
                    ("d", dentalId)
                );
                await s.ExecuteAsync("DELETE FROM public.dental_diagnosis WHERE dental_id = @d", ("d", dentalId));
                if (await s.HasColumnAsync("referrals", "dental_id"))
                {
                    // Since migration 0046 an issued dental referral's row points at the dental row and blocks its delete.
                    await s.ExecuteAsync("DELETE FROM public.referrals WHERE dental_id = @d", ("d", dentalId));
                }
            }
        );

        yield return Entity<MedicationActiveIngredient>(
            "medication_active_ingredients",
            (x, s) =>
                Task.FromResult(
                    new UpRow()
                        .Set("name", Trunc(x.Name))
                        .Set("unit_of_measurement", Trunc(x.UnitOfMeasurement))
                        .Set("fall_below", x.FallBelow)
                        .Set("remarks", x.Remarks)
                )
        );

        yield return Entity<MedicationBrand>(
            "medication_brands",
            async (x, s) =>
                new UpRow()
                    .Set("name", Trunc(x.Name))
                    .Set("active_ingredient_id", await s.IdAsync("medication_active_ingredients", x.ActiveIngredientId))
                    .Set("remarks", x.Remarks)
        );

        // SaBai reserves a quantity on a batch for pending orders (ReservedQuantity); upstream reserves whole
        // stock rows by status. The batch row therefore carries what is left after the reservations, and each
        // reservation is a row of its own (reserved or dispensed), written after it (see UpstreamSession,
        // "Order reservations"). The staff member who made the change is the user upstream's stock trigger logs.
        yield return Entity<MedicationStock>(
            "medication_stock",
            async (x, s) =>
            {
                await s.ActAsAsync(x.UpdatedByUserId);
                return new UpRow()
                    .Set("medication_brand_id", await s.IdAsync("medication_brands", x.MedicationBrandId))
                    .Set("quantity", x.Quantity - x.ReservedQuantity)
                    .Set("expiry", Ts(x.Expiry))
                    .Set("location", Trunc(x.Location))
                    .Set("stock_status", Label(x.StockStatus), "public.medication_status")
                    .Set("remarks", x.Remarks);
            },
            after: (x, s, _) => s.WriteReservationsAsync(x.Id)
        );

        yield return Entity<Order>(
            "orders",
            async (x, s) =>
                new UpRow()
                    .Set("consult_id", await s.IdAsync("consults", x.ConsultId))
                    .Set("dosage_instructions", x.DosageInstructions)
                    .Set("status", OrderStatusLabel(x.Status), "public.order_status")
                    .Set("quantity", x.Quantity),
            include: q => q.Include(x => x.Allocations),
            // Upstream's order_items list the stock rows reserved for the order. Each batch is written first
            // (which also writes this order's reservation row on it), then the items point at those rows.
            // A cancelled order holds nothing.
            after: async (x, s, id) =>
            {
                var batches = x.Status == OrderStatus.Cancelled ? [] : x.Allocations.Select(a => a.StockId).Distinct().ToList();
                var stockTable = ByTable["medication_stock"];
                foreach (var stockId in batches)
                {
                    await s.UpsertAsync(stockTable, stockId);
                }

                var items = new List<int>();
                foreach (var stockId in batches)
                {
                    items.Add(await s.ReservationKeyAsync(x.Id, stockId));
                }

                await s.SetOrderItemsAsync(int.Parse(id), items, x.DispensedById ?? x.UpdatedByUserId);
            },
            // Deleting a pending or cancelled order puts its reservation rows back; nobody is known here, so
            // upstream's stock trigger is bypassed for that.
            beforeDelete: (s, id) => s.SetOrderItemsAsync(int.Parse(id), [], null)
        );

        yield return Entity<Broadcast>(
            "broadcasts",
            async (x, s) =>
                new UpRow()
                    .Set("title", Trunc(x.Title))
                    .Set("body", x.Body)
                    .Set("severity", Label(x.Severity), "public.broadcast_severity")
                    // SaBai records the sender's email (or username); upstream links a users row. A sender
                    // that is not a staff account here (an imported name) leaves it null, as upstream allows.
                    .Set("created_by", await s.UuidAsync(Users, await s.StaffIdAsync(x.CreatedBy)))
                    .Set("created_at", Ts(x.CreatedAt))
                    .Set("published_at", x.PublishedAt is { } p ? Ts(p) : null)
                    .Set("attempts", x.Attempts)
        );
    }

    /// <summary>A referral's state, booth, party and money columns (all but what it is for and what it came from).</summary>
    private static async Task<UpRow> ReferralWorkflowAsync(Referral x, UpstreamSession s, UpRow row) =>
        row.Set("referral_state", ReferralStateLabel(x.ReferralState), "public.referral_state")
            // SaBai keeps the booth's outcome and the party's results apart; upstream has one column.
            .Set("referral_outcome", x.ReferralPartyResults ?? x.ReferralOutcome)
            .Set("created_at", Ts(x.CreatedAt))
            .Set("updated_at", Ts(x.UpdatedAt))
            .Set("referred_to_id", await s.UuidAsync("referral_partners", x.ReferredToId))
            .Set("member_in_charge_id", await s.UuidAsync(Users, x.MemberInChargeId))
            .Set("guardians_contacted", x.GuardiansContacted is { } g ? Label(g) : null, "public.guardians_contacted")
            .Set("class_of_service", x.ClassOfService is { } c ? Label(c) : null, "public.referral_service_class")
            .Set("description_of_service", x.DescriptionOfService)
            .Set("patient_summary_from_screening", x.PatientSummaryFromScreening)
            .Set("remarks_at_booth", x.RemarksAtBooth)
            .Set("referral_run_id", await s.IdAsync("referral_runs", x.ReferralRunId))
            .Set("member_on_run_id", await s.UuidAsync(Users, x.MemberOnRunId))
            .Set("present_at_referral_party", x.PresentAtReferralParty)
            .Set("follow_up", x.FollowUp)
            .Set("doctors_updated", x.DoctorsUpdated)
            .Set("amount_paid_usd", x.AmountPaidUsd)
            .Set("amount_paid_riels", x.AmountPaidRiels)
            .Set("member_who_paid_id", await s.UuidAsync(Users, x.MemberWhoPaidId));

    /// <summary>The referral columns of an upstream <c>dental</c> row.</summary>
    internal readonly record struct DentalReferralColumns(
        string? ReferredFor,
        ReferralPriority? Priority,
        string? Notes,
        string? RecommendedFacility
    );

    /// <summary>
    /// Upstream keeps one referral per dental row as four columns, SaBai any number of ordinary
    /// referrals. The oldest one fills the columns (an empty set clears them). Its text becomes
    /// upstream's <c>dental_referral_reason</c> when it is one of the enum's labels, else <c>other</c>
    /// with the text put in front of the notes, so nothing is lost. Any further referral is appended to the
    /// notes as <c>Also referred for: ...</c>. Notes are cut to upstream's <c>varchar(255)</c>.
    /// </summary>
    internal static DentalReferralColumns DentalReferral(IEnumerable<Referral> referrals)
    {
        var ordered = referrals
            .Where(x => x.Kind == ReferralKind.Dental)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToList();
        if (ordered.Count == 0)
        {
            return new DentalReferralColumns(null, null, null, null);
        }

        var first = ordered[0];
        var text = first.ReferredFor.Trim();
        string? reason;
        var notes = string.IsNullOrWhiteSpace(first.ReferralNotes) ? null : first.ReferralNotes.Trim();
        if (DentalReferralReason.ToUpstream(text) is { } label)
        {
            reason = label;
        }
        else if (string.Equals(text, DentalReferralReason.NoReason, StringComparison.OrdinalIgnoreCase))
        {
            reason = null;
        }
        else
        {
            reason = "other";
            notes = notes is null ? text : $"{text}: {notes}";
        }

        foreach (var more in ordered.Skip(1))
        {
            var line = $"Also referred for: {more.ReferredFor.Trim()}";
            notes = notes is null ? line : $"{notes}\n{line}";
        }

        return new DentalReferralColumns(reason, first.Priority, Trunc(notes), first.RecommendedFacility);
    }

    private static async Task<UpRow> MapDentalAsync(DentalConsult x, UpstreamSession s)
    {
        var referral = DentalReferral(x.Referrals);
        var row = new UpRow()
            .Set("visit_id", await s.IdAsync("visits", x.VisitId))
            .Set("previous_dental_visit", YesNo(x.PreviousDentalVisit), "public.dental_yes_no_unknown")
            .Set("extraction", x.Extraction)
            .Set("previous_dental_treatment", YesNo(x.PreviousDentalTreatment), "public.dental_yes_no_unknown")
            .Set("toothache", x.Toothache)
            .Set("dental_trauma", x.DentalTrauma)
            .Set("current_toothache", x.CurrentToothache)
            .Set("tooth_sensitivity", x.ToothSensitivity)
            .Set("bleeding_gums", x.BleedingGums)
            .Set(
                "brushing_frequency",
                BrushingFrequencies.Current(x.BrushingFrequency) switch
                {
                    null => null,
                    BrushingFrequency.MoreThanTwiceADay => "more than twice a day",
                    // Upstream has no "twice a day": its own migration 0045 moved "twice" to "once a day".
                    BrushingFrequency.TwiceADay or BrushingFrequency.OnceADay => "once a day",
                    BrushingFrequency.LessThanOnceADay => "less than once a day",
                    BrushingFrequency.Never => "never",
                    var other => throw new InvalidOperationException($"unknown brushing frequency {other}"),
                },
                "public.dental_brushing_frequency"
            )
            .Set("fluoride_toothpaste", YesNo(x.FluorideToothpaste), "public.dental_yes_no_unknown")
            .Set("sugar_consumption", Lower(x.SugarConsumption), "public.dental_sugar_consumption")
            .Set("other_dental_history", Trunc(x.OtherDentalHistory))
            .Set("chief_complaint", Trunc(x.ChiefComplaint))
            .Set("facial_symmetry", Lower(x.FacialSymmetry), "public.dental_facial_symmetry")
            .Set("facial_swelling", IsPresent(x.FacialSwelling))
            .Set(
                "lymphadenopathy",
                x.Lymphadenopathy switch
                {
                    null => null,
                    Lymphadenopathy.NotAssessed => "not assessed",
                    var v => v.ToString().ToLowerInvariant(),
                },
                "public.dental_absent_present_not_assessed"
            )
            .Set("mouth_opening", Lower(x.MouthOpening), "public.dental_normal_limited")
            .Set("oral_hygiene", Lower(x.OralHygiene), "public.dental_oral_hygiene")
            .Set("plaque", Lower(x.Plaque), "public.dental_plaque")
            .Set("calculus", IsPresent(x.Calculus))
            .Set("gingival_condition", Lower(x.GingivalCondition), "public.dental_gingival_condition")
            .Set(
                "caries",
                x.Caries switch
                {
                    null => null,
                    CariesStatus.NonCavitated => "non-cavitated",
                    var v => v.ToString().ToLowerInvariant(),
                },
                "public.dental_caries"
            )
            .Set("missing_teeth", IsPresent(x.MissingTeeth))
            .Set("fractured_teeth", IsPresent(x.FracturedTeeth))
            .Set("mucosal_lesions", IsPresent(x.MucosalLesions))
            .Set(
                "malocclusion",
                x.Malocclusion switch
                {
                    null => null,
                    Malocclusion.NotSuspected => "not suspected",
                    var v => v.ToString().ToLowerInvariant(),
                },
                "public.dental_malocclusion"
            )
            .Set("fluoride_status", Done(x.FluorideDone), "public.dental_done_not_done")
            .Set("fluoride_operator", Trunc(x.FluorideOperator))
            .Set("fluoride_tooth_number", Trunc(x.FluorideToothNumbers))
            .Set("sealant_status", Done(x.SealantDone), "public.dental_done_not_done")
            .Set("sealant_operator", Trunc(x.SealantOperator))
            .Set("sealant_tooth_number", Trunc(x.SealantToothNumbers))
            .Set("sdf_status", Done(x.SdfDone), "public.dental_done_not_done")
            .Set("sdf_operator", Trunc(x.SdfOperator))
            .Set("sdf_tooth_number", Trunc(x.SdfToothNumbers))
            .Set("scaling_status", Done(x.ScalingDone), "public.dental_done_not_done")
            .Set("scaling_operator", Trunc(x.ScalingOperator))
            .Set("scaling_tooth_number", Trunc(x.ScalingToothNumbers))
            .Set("remarks", Trunc(x.Remarks))
            .Set("mouth_photo_file_id", await s.IdAsync("files", x.ImageFileId))
            .Set("created_at", x.RecordedAt is { } r ? Tz(r) : null);

        // Upstream's migration 0046 keeps every issued dental referral as a referrals row (its trigger makes it
        // from these columns) and refuses to take one back: a dental row with such a row cannot go back to no
        // reason or 'not referred'. When SaBai has no referral for it (any more), the columns are left as they are.
        var unrefers = referral.ReferredFor is null || referral.ReferredFor == "not referred";
        if (unrefers && await DentalReferralIssuedAsync(x, s))
        {
            return row;
        }

        return row.Set("referred_for", referral.ReferredFor, "public.dental_referral_reason")
            .Set("referral_priority", Lower(referral.Priority), "public.dental_referral_priority")
            .Set("referral_notes", referral.Notes)
            .Set("recommended_facility", Trunc(referral.RecommendedFacility));
    }

    /// <summary>Whether upstream (migration 0046 or later) has a referrals row for this dental record.</summary>
    private static async Task<bool> DentalReferralIssuedAsync(DentalConsult x, UpstreamSession s) =>
        await s.HasColumnAsync("referrals", "dental_id")
        && await s.ExistingKeyAsync("dental", x.Id) is { } key
        && await s.ExistsAsync("SELECT 1 FROM public.referrals WHERE dental_id = @d", ("d", int.Parse(key)));

    /// <summary>
    /// The state, booth, party and money of the dental record's first referral (the one its columns carry), written
    /// onto the referrals row upstream's trigger made for it (migration 0046). What it is for, its summary and notes
    /// are the trigger's, from the dental columns. Nothing to do on an older upstream or before one is issued.
    /// </summary>
    private static async Task WriteDentalReferralWorkflowAsync(DentalConsult x, UpstreamSession s, int dentalId)
    {
        var first = x.Referrals.Where(r => r.Kind == ReferralKind.Dental).OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).FirstOrDefault();
        if (first is null || !await s.HasColumnAsync("referrals", "dental_id"))
        {
            return;
        }

        await s.UpdateWhereAsync("referrals", await ReferralWorkflowAsync(first, s, new UpRow()), "dental_id = @d", ("d", dentalId));
    }

    /// <summary>Upstream's order statuses are <c>PENDING</c>, <c>APPROVED</c> and <c>CANCELLED</c>; a dispensed order is the approved one.</summary>
    public static string OrderStatusLabel(OrderStatus status) =>
        status switch
        {
            OrderStatus.Dispensed => "APPROVED",
            _ => Label(status),
        };

    /// <summary>The enum's JSON name when it has one (<c>male</c>, <c>PENDING</c>, <c>Ear Nose Throat</c>), else its name.</summary>
    public static string Label<T>(T value)
        where T : struct, Enum =>
        typeof(T).GetField(value.ToString())?.GetCustomAttribute<JsonStringEnumMemberNameAttribute>()?.Name
        ?? value.ToString();

    /// <summary>
    /// Upstream has New, Seen and Completed. SaBai's older states fold into the nearest one so the
    /// legacy app can still show them.
    /// </summary>
    public static string ReferralStateLabel(ReferralState state) =>
        state switch
        {
            ReferralState.New or ReferralState.None => "New",
            ReferralState.Seen or ReferralState.Outgoing => "Seen",
            _ => "Completed",
        };

    private static string? Lower<T>(T? value)
        where T : struct, Enum => value?.ToString().ToLowerInvariant();

    private static string? YesNo(YesNoUnknown? value) => Lower(value);

    private static bool? IsPresent(AbsentPresent? value) =>
        value is null ? null : value == AbsentPresent.Present;

    private static string? Done(bool? value) =>
        value switch
        {
            null => null,
            true => "done",
            false => "not done",
        };

    /// <summary>Cuts text to upstream's <c>varchar(255)</c>.</summary>
    public static string? Trunc(string? value) =>
        value is { Length: > 255 } ? value[..255] : value;

    /// <summary>For <c>timestamp with time zone</c> columns.</summary>
    internal static DateTimeOffset Tz(DateTimeOffset value) => value.ToUniversalTime();

    /// <summary>For <c>timestamp without time zone</c> columns, which upstream fills with UTC.</summary>
    internal static DateTime Ts(DateTimeOffset value) =>
        DateTime.SpecifyKind(value.UtcDateTime, DateTimeKind.Unspecified);

    internal static string ContentTypeOf(string fileName) =>
        Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".pdf" => "application/pdf",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".png" => "image/png",
            ".docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            _ => "application/octet-stream",
        };
}
