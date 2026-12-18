"use client";

import { useOptimistic, useState, useTransition } from "react";
import { updateAddressTagsForContacts } from "@/lib/actions";

type ContactOption = { id: string; name: string; tagIds: string[] };
type TagOption = { id: string; name: string };
type ContactTagUpdate = { contactId: string; tagId: string; checked: boolean };

export function BulkAddressTagEditor({
  contacts,
  tags,
}: {
  contacts: ContactOption[];
  tags: TagOption[];
}) {
  const [selectedTagId, setSelectedTagId] = useState("");
  const [isPending, startTransition] = useTransition();
  const [optimisticContacts, updateOptimisticTag] = useOptimistic(
    contacts,
    (currentContacts, update: ContactTagUpdate) =>
      currentContacts.map((contact) => {
        if (contact.id !== update.contactId) return contact;
        const tagIds = update.checked
          ? [...new Set([...contact.tagIds, update.tagId])]
          : contact.tagIds.filter((tagId) => tagId !== update.tagId);
        return { ...contact, tagIds };
      }),
  );

  if (contacts.length === 0 || tags.length === 0) return null;

  const selectedTag = tags.find((tag) => tag.id === selectedTagId);
  const optimisticContactsById = new Map(
    optimisticContacts.map((contact) => [contact.id, contact]),
  );

  return (
    <details className="bulk-address-tag-editor">
      <summary>Update tags for multiple contacts</summary>
      <p>
        Choose a tag, then check a contact to add it or uncheck to remove it.
        Contacts sharing an address share its tags.
      </p>
      <div className="bulk-tag-actions">
        <label htmlFor="bulk-address-tag">Tag</label>
        <select
          disabled={isPending}
          id="bulk-address-tag"
          onChange={(event) => setSelectedTagId(event.currentTarget.value)}
          value={selectedTagId}
        >
          <option disabled value="">
            Choose a tag
          </option>
          {tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
      </div>
      {isPending && <p role="status">Saving tag changes...</p>}
      <fieldset className="bulk-tag-contact-selection">
        <legend>Contacts</legend>
        <ul>
          {contacts.map((contact) => (
            <li key={contact.id}>
              <label>
                <input
                  aria-label={`Select ${contact.name}`}
                  checked={
                    selectedTagId !== "" &&
                    (optimisticContactsById.get(contact.id)?.tagIds.includes(selectedTagId) ??
                      false)
                  }
                  disabled={!selectedTag || isPending}
                  onChange={(event) => {
                    if (!selectedTag) return;
                    const formData = new FormData();
                    formData.set("contactId", contact.id);
                    formData.set("tagId", selectedTag.id);
                    const checked = event.currentTarget.checked;
                    formData.set("operation", checked ? "add" : "remove");
                    startTransition(async () => {
                      updateOptimisticTag({
                        contactId: contact.id,
                        tagId: selectedTag.id,
                        checked,
                      });
                      await updateAddressTagsForContacts(formData);
                    });
                  }}
                  type="checkbox"
                />
                <span>{contact.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </details>
  );
}
