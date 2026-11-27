export const membershipPdfPath = "/formulari-soci-editable.pdf";

export const memberPdfFields = [
  "firstName", "lastName", "birthDate", "idNumber", "address", "town", "postcode", "email", "phone",
] as const;
export const bankPdfFields = ["bankFirstName", "bankLastName", "iban"] as const;
export const guardianPdfFields = ["guardianFirstName", "guardianLastName", "guardianId"] as const;

export async function signedMembershipPdf(
  data: FormData,
  signatures: { member: string; guardian?: string },
) {
  const [{ PDFDocument }, response] = await Promise.all([
    import("pdf-lib"),
    fetch(membershipPdfPath),
  ]);
  if (!response.ok) throw Error("fileError");
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  const form = pdf.getForm();
  const date = new Intl.DateTimeFormat("ca-ES", {
    timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date());
  form.getTextField("date").setText(date);
  for (const name of [...memberPdfFields, ...bankPdfFields, ...guardianPdfFields]) {
    const value = String(data.get(name) ?? "").trim();
    if (value) {
      form.getTextField(name).setText(name === "birthDate"
        ? value.split("-").reverse().join("/")
        : value);
    }
  }
  for (const name of ["imageConsent", "emailConsent"]) {
    form.getRadioGroup(name).select(data.get(name) === "yes" ? "yes" : "no");
  }
  form.flatten();

  const page = pdf.getPage(0);
  const annotations = page.node.Annots();
  if (annotations) {
    // Flattening removes widget objects, but pdf-lib can leave their references on the page.
    for (let index = annotations.size() - 1; index >= 0; index--) {
      if (!pdf.context.lookup(annotations.get(index))) annotations.remove(index);
    }
  }
  for (const [name, value] of Object.entries(signatures)) {
    if (!value) continue;
    const ink = await pdf.embedPng(value);
    page.drawImage(ink, { x: name === "member" ? 88 : 380, y: 35, width: 146, height: 42 });
  }
  const bytes = await pdf.save();
  return new File([new Uint8Array(bytes)], "formulari-soci-signat.pdf", { type: "application/pdf" });
}
