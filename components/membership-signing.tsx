"use client";

import { useRef, useState, type PointerEvent } from "react";
import { bankPdfFields, guardianPdfFields, memberPdfFields, membershipPdfPath } from "@/lib/membership-pdf";
import type { Locale } from "@/i18n/routing";

const copy = {
  ca: {
    online: "Emplena i signa en línia", manual: "Prefereixo adjuntar un arxiu", download: "Descarrega el PDF editable",
    downloadHelp: "Per signar el PDF, fes servir l’eina de dibuix del lector o tria «Emplena i signa en línia».",
    member: "Dades del soci", bank: "Dades del titular del compte", guardian: "Dades del pare, mare o tutor",
    memberInk: "Signatura del soci", guardianInk: "Signatura del pare, mare o tutor",
    help: "Dibuixa la signatura amb el dit o el ratolí.", clear: "Esborra la signatura",
    image: "Autoritzo l’ús d’imatges en les activitats del club", mail: "Autoritzo rebre informació del club per correu electrònic",
    yes: "Autoritzo", no: "No autoritzo", missing: "Completa les signatures abans d’enviar el formulari.",
    fields: ["Nom", "Cognoms", "Data de naixement", "DNI", "Adreça", "Població", "Codi postal", "Correu electrònic", "Telèfon", "Nom del titular", "Cognoms del titular", "IBAN", "Nom del tutor", "Cognoms del tutor", "DNI del tutor"],
  },
  es: {
    online: "Rellena y firma en línea", manual: "Prefiero adjuntar un archivo", download: "Descarga el PDF editable",
    downloadHelp: "Para firmar el PDF, usa la herramienta de dibujo del lector o elige «Rellena y firma en línea».",
    member: "Datos del socio", bank: "Datos del titular de la cuenta", guardian: "Datos del padre, madre o tutor",
    memberInk: "Firma del socio", guardianInk: "Firma del padre, madre o tutor",
    help: "Dibuja la firma con el dedo o el ratón.", clear: "Borra la firma",
    image: "Autorizo el uso de imágenes en las actividades del club", mail: "Autorizo recibir información del club por correo electrónico",
    yes: "Autorizo", no: "No autorizo", missing: "Completa las firmas antes de enviar el formulario.",
    fields: ["Nombre", "Apellidos", "Fecha de nacimiento", "DNI", "Dirección", "Localidad", "Código postal", "Correo electrónico", "Teléfono", "Nombre del titular", "Apellidos del titular", "IBAN", "Nombre del tutor", "Apellidos del tutor", "DNI del tutor"],
  },
  en: {
    online: "Fill in and sign online", manual: "I prefer to attach a file", download: "Download the fillable PDF",
    downloadHelp: "To sign the PDF, use your reader’s drawing tool or choose “Fill in and sign online”.",
    member: "Member details", bank: "Bank account holder", guardian: "Parent or guardian details",
    memberInk: "Member signature", guardianInk: "Parent or guardian signature",
    help: "Draw your signature with your finger or mouse.", clear: "Clear signature",
    image: "I consent to the use of images from club activities", mail: "I agree to receive club information by email",
    yes: "I agree", no: "I do not agree", missing: "Complete the signatures before submitting the form.",
    fields: ["First name", "Last name", "Date of birth", "ID number", "Address", "Town", "Postcode", "Email", "Phone", "Account holder’s first name", "Account holder’s last name", "IBAN", "Guardian’s first name", "Guardian’s last name", "Guardian’s ID number"],
  },
};
export const signingCopy = (locale: Locale) => copy[locale];

function SignaturePad({ label, locale, onChange }: {
  label: string; locale: Locale; onChange: (value: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const moved = useRef(false);
  const [signed, setSigned] = useState(false);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const c = event.currentTarget;
    const box = c.getBoundingClientRect();
    return [(event.clientX - box.left) * c.width / box.width, (event.clientY - box.top) * c.height / box.height] as const;
  }

  return (
    <div className="membership-signature">
      <strong>{label}</strong>
      <p>{copy[locale].help}</p>
      <canvas ref={canvas} width={700} height={202} aria-label={label}
        onPointerDown={(event) => {
          if (event.button !== 0 || pointer.current !== null) return;
          const c = event.currentTarget;
          const ctx = c.getContext("2d");
          if (!ctx) return;
          c.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          moved.current = false;
          ctx.beginPath();
          ctx.moveTo(...point(event));
        }}
        onPointerMove={(event) => {
          if (event.pointerId !== pointer.current) return;
          const ctx = event.currentTarget.getContext("2d");
          if (!ctx) return;
          ctx.strokeStyle = "#17284d";
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.lineTo(...point(event));
          ctx.stroke();
          moved.current = true;
        }}
        onLostPointerCapture={(event) => {
          if (event.pointerId !== pointer.current) return;
          pointer.current = null;
          if (!moved.current) return;
          onChange(event.currentTarget.toDataURL("image/png"));
          setSigned(true);
        }}
      />
      <button type="button" disabled={!signed} onClick={() => {
        const c = canvas.current;
        if (c) c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
        onChange("");
        setSigned(false);
      }}>{copy[locale].clear}</button>
    </div>
  );
}

export function MembershipSigning({ locale, email, debit, junior, today, onBirthDate, onMember, onGuardian }: {
  locale: Locale; email?: string; debit: boolean; junior: boolean; today: string;
  onBirthDate: (value: string) => void;
  onMember: (value: string) => void; onGuardian: (value: string) => void;
}) {
  const t = copy[locale];
  return (
    <div className="membership-online-fields">
      <fieldset>
        <legend>{t.member}</legend>
        <div className="membership-form-grid">
          {memberPdfFields.filter((name) => name !== "phone").map((name, index) => (
            <label key={name}>{t.fields[index]}<input name={name} required maxLength={name === "birthDate" ? 10 : 75}
              type={name === "email" ? "email" : name === "birthDate" ? "date" : "text"}
              max={name === "birthDate" ? today : undefined}
              onChange={name === "birthDate" ? (event) => onBirthDate(event.target.value) : undefined}
              defaultValue={name === "email" ? email : undefined} /></label>
          ))}
        </div>
      </fieldset>
      {debit && <fieldset>
        <legend>{t.bank}</legend>
        <div className="membership-form-grid">
          {bankPdfFields.map((name, index) => (
            <label key={name}>{t.fields[index + 9]}<input name={name} maxLength={name === "iban" ? 42 : 75} required /></label>
          ))}
        </div>
      </fieldset>}
      {junior && <fieldset>
        <legend>{t.guardian}</legend>
        <div className="membership-form-grid">
          {guardianPdfFields.map((name, index) => (
            <label key={name}>{t.fields[index + 12]}<input name={name} maxLength={75} required /></label>
          ))}
        </div>
      </fieldset>}
      <p><a href={membershipPdfPath} target="_blank" rel="noreferrer">{t.download}</a></p>
      <div className="membership-form-grid">
        {[["imageConsent", t.image], ["emailConsent", t.mail]].map(([name, label]) => (
          <label key={name}>{label}<select name={name} defaultValue="no">
            <option value="no">{t.no}</option><option value="yes">{t.yes}</option>
          </select></label>
        ))}
      </div>
      <SignaturePad label={t.memberInk} locale={locale} onChange={onMember} />
      {junior && <SignaturePad label={t.guardianInk} locale={locale} onChange={onGuardian} />}
    </div>
  );
}
