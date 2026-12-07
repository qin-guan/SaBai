export default function PatientDetailSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading patient"
      className="min-h-screen flex-1 p-8"
    >
      <div className="w-full mx-auto animate-pulse">
        {/* Matches Breadcrumbs height */}
        <div className="h-5 w-48 bg-slate-400 rounded mb-6" />
        <div className="bg-white rounded-xl shadow-sm border border-slate-300 p-6">
          <div className="h-8 w-48 bg-slate-400 rounded mb-4" />
          <div className="h-4 w-64 bg-slate-300 rounded mb-2" />
          <div className="h-4 w-56 bg-slate-300 rounded" />
        </div>
      </div>
    </div>
  );
}
