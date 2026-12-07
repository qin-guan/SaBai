using System.Net.Http.Json;
using System.Text.Json;
using SaBai.Tests.Support;

namespace SaBai.Tests.Import;

/// <summary>
/// Reads imported orders and batches back through the API the way the apps do (pharmacist queue,
/// order list, stock list, medication history), so the tests check what a pharmacist would see, not
/// only the rows. The shared test database holds other tests' orders: callers look up imported ids.
/// </summary>
internal static class ImportedOrdersApi
{
    public sealed record Queued(JsonElement Patient, JsonElement Visit, JsonElement Order);

    /// <summary>The order in <c>GET /pharmacy-orders</c> (pending orders by patient and visit), or null when it is not queued.</summary>
    public static async Task<Queued?> FindInQueueAsync(HttpClient pharmacist, Guid orderId)
    {
        var queue = await pharmacist.GetFromJsonAsync<JsonElement>("/pharmacy-orders", ApiJson.Options);
        foreach (var patient in queue.EnumerateArray())
        {
            foreach (var visit in patient.GetProperty("visits").EnumerateArray())
            {
                foreach (var order in visit.GetProperty("orders").EnumerateArray())
                {
                    if (ClinicSetup.ReadGuid(order, "orderId") == orderId)
                    {
                        return new Queued(patient.GetProperty("patient"), visit, order);
                    }
                }
            }
        }

        return null;
    }

    /// <summary><c>GET /orders/{id}</c> as the order endpoints return it (null when there is no such order).</summary>
    public static async Task<JsonElement?> GetOrderAsync(HttpClient client, Guid orderId)
    {
        var response = await client.GetAsync($"/orders/{orderId}");
        return response.StatusCode == System.Net.HttpStatusCode.NotFound
            ? null
            : await response.Content.ReadFromJsonAsync<JsonElement>(ApiJson.Options);
    }

    /// <summary>The batch in <c>GET /medication-stock</c> (which leaves out empty batches), or null.</summary>
    public static async Task<JsonElement?> FindBatchAsync(HttpClient pharmacist, Guid stockId)
    {
        var stock = await pharmacist.GetFromJsonAsync<JsonElement>("/medication-stock", ApiJson.Options);
        foreach (var batch in stock.EnumerateArray())
        {
            if (ClinicSetup.ReadGuid(batch, "id") == stockId)
            {
                return batch;
            }
        }

        return null;
    }

    /// <summary><c>GET /medication-history?brandId=</c>: the dispensed orders and quantity adjustments of a brand.</summary>
    public static async Task<List<JsonElement>> HistoryAsync(HttpClient pharmacist, Guid brandId) =>
        (await pharmacist.GetFromJsonAsync<JsonElement>($"/medication-history?brandId={brandId}", ApiJson.Options)).EnumerateArray().ToList();

    /// <summary><c>GET /medication-stock/{id}/changes</c>: a batch's change log, newest first.</summary>
    public static async Task<List<JsonElement>> ChangesAsync(HttpClient pharmacist, Guid stockId) =>
        (await pharmacist.GetFromJsonAsync<JsonElement>($"/medication-stock/{stockId}/changes", ApiJson.Options)).EnumerateArray().ToList();
}
