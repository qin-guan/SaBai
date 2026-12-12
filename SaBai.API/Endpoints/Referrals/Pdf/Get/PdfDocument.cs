using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace SaBai.API.Endpoints.Referrals.Pdf.Get;

/// <summary>Text printed on a referral PDF.</summary>
/// <param name="AgeAtConsult">Age on the consult date (a dental referral: on the dental consult date).</param>
/// <param name="Priority">Printed only when set.</param>
/// <param name="RecommendedFacility">Printed only when set.</param>
/// <param name="PhoneNumber">The patient's contact number; "Not recorded" when unset.</param>
/// <param name="Consult">The consultation the referral was made at: a doctor's consult for a medical
/// referral, the dental consult for a dental one. Null leaves the section out.</param>
public sealed record ReferralPdfContent(
    string PatientDisplayId,
    string PatientName,
    string VillageName,
    string Gender,
    string DateOfBirth,
    int AgeAtConsult,
    string? DrugAllergy,
    string ReferredOn,
    string ReferredFor,
    string? ReferralNotes,
    string? ClinicReferredTo,
    string? ClassOfService,
    string? GuardiansContacted,
    string? DescriptionOfService,
    string? PatientSummaryFromScreening,
    string? RemarksAtBooth,
    ReferralPdfConsult? Consult,
    string? Priority = null,
    string? RecommendedFacility = null,
    string? PhoneNumber = null
);

/// <summary>The consultation block of a referral PDF.</summary>
/// <param name="Title">Section title ("Consultation", "Dental consultation").</param>
/// <param name="Doctor">Printed when set (dental consults record no doctor).</param>
/// <param name="Before">Text sections printed before the diagnoses.</param>
/// <param name="After">Text sections printed after the diagnoses.</param>
public sealed record ReferralPdfConsult(
    string Title,
    string Date,
    string? Doctor,
    IReadOnlyList<ReferralPdfSection> Before,
    IReadOnlyList<ReferralPdfDiagnosis> Diagnoses,
    IReadOnlyList<ReferralPdfSection> After
);

/// <summary>A labelled block of text on a referral PDF.</summary>
public sealed record ReferralPdfSection(string Label, string? Value);

/// <summary>One diagnosis line on a referral PDF.</summary>
public sealed record ReferralPdfDiagnosis(string? Category, string Details, bool ShowCategory = true);

/// <summary>Builds the referral report with QuestPDF.</summary>
public static class PdfDocument
{
    private const string KhmerFontFamily = "Noto Sans Khmer";
    private const string NotRecorded = "Not recorded";

    static PdfDocument()
    {
        QuestPDF.Settings.License = LicenseType.Community;

        var assembly = typeof(PdfDocument).Assembly;
        foreach (
            var resource in new[]
            {
                "SaBai.API.Fonts.NotoSansKhmer-Regular.ttf",
                "SaBai.API.Fonts.NotoSansKhmer-SemiBold.ttf",
            }
        )
        {
            using var stream =
                assembly.GetManifestResourceStream(resource)
                ?? throw new InvalidOperationException(
                    $"Embedded font resource '{resource}' was not found."
                );
            FontManager.RegisterFont(stream);
        }
    }

    public static byte[] Create(ReferralPdfContent c)
    {
        return Document
            .Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4);
                    page.Margin(2, Unit.Centimetre);
                    page.PageColor(Colors.White);
                    page.DefaultTextStyle(style =>
                        style
                            .FontSize(10.5f)
                            .Fallback(fallback => fallback.FontFamily(KhmerFontFamily))
                    );

                    page.Header()
                        .Column(header =>
                        {
                            header
                                .Item()
                                .Text($"Referral report  ·  {c.PatientDisplayId}")
                                .SemiBold()
                                .FontSize(18);
                            header
                                .Item()
                                .Text($"Referred on {c.ReferredOn}")
                                .FontColor(Colors.Grey.Darken2);
                            header
                                .Item()
                                .PaddingTop(6)
                                .LineHorizontal(1)
                                .LineColor(Colors.Grey.Lighten2);
                        });

                    page.Content()
                        .PaddingVertical(8)
                        .Column(column =>
                        {
                            column.Spacing(3);

                            SectionTitle(column, "Patient details");
                            Field(column, "Name", $"{c.PatientName} ({c.PatientDisplayId})");
                            Field(column, "Patient ID", c.PatientDisplayId);
                            Field(column, "Village", c.VillageName);
                            Field(column, "Gender", c.Gender);
                            Field(column, "Phone number", c.PhoneNumber);
                            Field(column, "Date of birth", $"{c.DateOfBirth} (age {c.AgeAtConsult} at consult)");
                            Field(column, "Drug allergy", c.DrugAllergy);

                            SectionTitle(column, "Referral");
                            Field(column, "Referral type", c.ReferredFor);
                            Stacked(column, "Referral notes", c.ReferralNotes);
                            if (!string.IsNullOrWhiteSpace(c.Priority))
                            {
                                Field(column, "Priority", c.Priority);
                            }

                            if (!string.IsNullOrWhiteSpace(c.RecommendedFacility))
                            {
                                Field(column, "Recommended facility", c.RecommendedFacility);
                            }

                            SectionTitle(column, "Referral booth");
                            Field(column, "Clinic referred to", c.ClinicReferredTo);
                            Field(column, "Class of service", c.ClassOfService);
                            Field(column, "Guardians contacted", c.GuardiansContacted);
                            Stacked(column, "Description of service", c.DescriptionOfService);
                            Stacked(column, "Patient summary from screening", c.PatientSummaryFromScreening);
                            Stacked(column, "Remarks", c.RemarksAtBooth);

                            if (c.Consult is { } consult)
                            {
                                SectionTitle(column, consult.Title);
                                Field(column, "Date", consult.Date);
                                if (consult.Doctor is not null)
                                {
                                    Field(column, "Doctor", consult.Doctor);
                                }

                                foreach (var section in consult.Before)
                                {
                                    Stacked(column, section.Label, section.Value);
                                }

                                column.Item().EnsureSpace(48).Text("Diagnoses").SemiBold();
                                if (consult.Diagnoses.Count == 0)
                                {
                                    column.Item().Text(NotRecorded).FontColor(Colors.Grey.Darken1);
                                }
                                else
                                {
                                    foreach (var diagnosis in consult.Diagnoses)
                                    {
                                        var category = string.IsNullOrWhiteSpace(diagnosis.Category)
                                            ? "Uncategorised"
                                            : diagnosis.Category;
                                        column
                                            .Item()
                                            .Text(
                                                diagnosis.ShowCategory
                                                    ? $"•  {category}: {diagnosis.Details}"
                                                    : $"•  {diagnosis.Details}"
                                            );
                                    }
                                }

                                foreach (var section in consult.After)
                                {
                                    Stacked(column, section.Label, section.Value);
                                }
                            }
                        });

                    page.Footer()
                        .Row(row =>
                        {
                            row.RelativeItem()
                                .Text("Project SaBai  ·  Referral report")
                                .FontSize(8.5f)
                                .FontColor(Colors.Grey.Darken1);
                            row.AutoItem()
                                .Text(text =>
                                {
                                    text.DefaultTextStyle(x => x.FontSize(8.5f));
                                    text.Span(c.PatientDisplayId);
                                    text.Span("  ·  Page ");
                                    text.CurrentPageNumber();
                                    text.Span(" of ");
                                    text.TotalPages();
                                });
                        });
                });
            })
            .GeneratePdf();
    }

    private static void SectionTitle(ColumnDescriptor column, string title) =>
        column
            .Item()
            .EnsureSpace(60)
            .PaddingTop(10)
            .BorderBottom(1)
            .BorderColor(Colors.Grey.Lighten1)
            .PaddingBottom(2)
            .ShowEntire()
            .Text(title)
            .SemiBold()
            .FontSize(12);

    private static void Field(ColumnDescriptor column, string label, string? value) =>
        column
            .Item()
            .ShowEntire()
            .Row(row =>
            {
                row.ConstantItem(140).Text(label).SemiBold();
                row.RelativeItem().Element(x => Value(x, value));
            });

    private static void Stacked(ColumnDescriptor column, string label, string? value)
    {
        column.Item().EnsureSpace(48).PaddingTop(3).Text(label).SemiBold();
        column.Item().Element(x => Value(x, value));
    }

    private static void Value(IContainer container, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            container.Text(NotRecorded).FontColor(Colors.Grey.Darken1);
        }
        else
        {
            container.Text(value);
        }
    }
}
