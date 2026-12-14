/** Shown on the staff pages while the site runs on demo data (NEXT_PUBLIC_USE_MOCK is not "false"). */
export function StaffUnavailable() {
  return (
    <div className="rounded-sign border border-line border-l-4 border-l-signal bg-surface p-5">
      <p className="font-display text-xl font-bold uppercase text-ivory">Login staf belum aktif di sini</p>
      <p className="mt-2 text-muted">
        Situs ini sedang memakai data demo tanpa database, jadi belum ada akun staf. Warga tetap bisa melapor dan mengonfirmasi perbaikan
        tanpa login.
      </p>
    </div>
  );
}
