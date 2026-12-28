"use client";

import { ArrowLeft } from "lucide-react";
import { BackLink } from "@/components/features/viewers/Viewers.styles";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/hooks/api/api-client";
import {
  SearchContainer,
  SearchIconWrapper,
  SearchIcon,
  SearchInput,
  SearchClearButton,
  ClearIcon,
  AllCreatorsLayout,
  AllCreatorsHeader,
  AllCreatorsTabs,
  AllCreatorsTabButton,
  AllCreatorsPanel,
  AllCreatorsState,
  TableScrollWrapper,
  RequestsTable,
  TableHeaderCell,
  TableBodyCell,
} from "@/components/features/all-creators/AllCreators.styles";

import { useDebounce } from "@/hooks/ui/use-debounce";

type BillingRow = {
  id: string;
  email: string | null;
  companyName: string | null;
  reference: string | null;
  paymentReference?: string | null;
  description: string | null;
  itemType?: string;
  amount: string;
  currency: string;
  status: string;
  method: string | null;
  isActive?: boolean;
  createdAt: string | null;
  nextRenewalAt?: string | null;
  emailStatus?: string | null;
  emailSentAt?: string | null;
};
type BillingKind = "subscription" | "renewal" | "content";
type BillingHistory = { items: BillingRow[]; page: number; hasMore: boolean };

export function BillingHistory({ creatorId }: { creatorId?: string }) {
  const [kind, setKind] = useState<BillingKind>("subscription");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debouncedSearch = useDebounce(search.trim());
  const updateSearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };
  const tabs: BillingKind[] = creatorId
    ? ["subscription", "renewal"]
    : ["subscription", "renewal", "content"];
  const tabLabel = (tab: BillingKind) =>
    tab === "subscription"
      ? "Subscription Payment History"
      : tab === "renewal"
        ? "Subscription Renewals"
        : "Content Buy / Rent — ePay";
  const query = useQuery({
    refetchInterval: 15_000,
    queryKey: ["admin-billing-history", creatorId, kind, page, debouncedSearch],
    queryFn: async () => {
      const response = await apiClient<BillingHistory>(
        `/payment/admin/billing-history?kind=${kind}&page=${page}&search=${encodeURIComponent(debouncedSearch)}${creatorId ? `&creatorId=${encodeURIComponent(creatorId)}` : ""}`,
      );
      if (!response.success || !response.data)
        throw new Error(response.message || "Failed to load billing history");
      return response.data;
    },
  });
  return (
    <AllCreatorsLayout>
      {creatorId && (
        <BackLink href={`/all-creators/${creatorId}`}>
          <ArrowLeft size={16} />
          Back to Creator Details
        </BackLink>
      )}
      <h1>{creatorId ? "Subscription Billing History" : "Billing History"}</h1>
      <AllCreatorsHeader>
        <AllCreatorsTabs>
          {tabs.map((tab) => (
            <AllCreatorsTabButton
              key={tab}
              type="button"
              $active={kind === tab}
              onClick={() => {
                setKind(tab);
                setPage(1);
              }}
            >
              {tabLabel(tab)}
            </AllCreatorsTabButton>
          ))}
        </AllCreatorsTabs>
      </AllCreatorsHeader>
      <SearchContainer>
        <SearchIconWrapper>
          <SearchIcon />
        </SearchIconWrapper>
        <SearchInput
          ref={searchInputRef}
          type="search"
          aria-label="Search billing history"
          placeholder={
            kind === "renewal"
              ? "Search name, email, company, agreement or plan..."
              : "Search name, email, company, transaction or content..."
          }
          value={search}
          onChange={(event) => updateSearch(event.target.value)}
        />
        {search && (
          <SearchClearButton
            type="button"
            aria-label="Clear billing search"
            onClick={() => {
              updateSearch("");
              searchInputRef.current?.focus();
            }}
          >
            <ClearIcon />
          </SearchClearButton>
        )}
      </SearchContainer>
      <AllCreatorsPanel>
        {query.isPending ? (
          <AllCreatorsState>Loading billing history…</AllCreatorsState>
        ) : query.isError ? (
          <AllCreatorsState>
            {query.error.message}
            <button onClick={() => void query.refetch()}>Retry</button>
          </AllCreatorsState>
        ) : !query.data.items.length ? (
          <AllCreatorsState>No billing history found.</AllCreatorsState>
        ) : (
          <TableScrollWrapper>
            <RequestsTable>
              <thead>
                <tr>
                  {(kind === "renewal"
                    ? [
                        "Last Paid",
                        "Next Renewal",
                        "Customer",
                        "Company Name",
                        "Subscription Plan",
                        "Billing Cycle",
                        "Agreement ID",
                        "Amount",
                        "Status",
                      ]
                    : [
                        "Date",
                        "Customer",
                        "Company Name",
                        kind === "subscription"
                          ? "Subscription Plan"
                          : "Content Name",
                        "Type",
                        "Transaction",
                        "Amount",
                        "Method",
                        "Status",
                        ...(kind === "subscription" ? ["Email"] : []),
                      ]
                  ).map((label) => (
                    <TableHeaderCell key={label}>{label}</TableHeaderCell>
                  ))}
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((row) =>
                  kind === "renewal" ? (
                    <tr key={row.id}>
                      <TableBodyCell>
                        {row.createdAt
                          ? new Date(row.createdAt).toLocaleString()
                          : "—"}
                      </TableBodyCell>
                      <TableBodyCell>
                        {row.nextRenewalAt
                          ? new Date(row.nextRenewalAt).toLocaleString()
                          : "—"}
                      </TableBodyCell>
                      <TableBodyCell>{row.email || "—"}</TableBodyCell>
                      <TableBodyCell>{row.companyName || "—"}</TableBodyCell>
                      <TableBodyCell>{row.description || "—"}</TableBodyCell>
                      <TableBodyCell>{row.itemType || "—"}</TableBodyCell>
                      <TableBodyCell>{row.reference || "—"}</TableBodyCell>
                      <TableBodyCell>
                        {row.amount} {row.currency}
                      </TableBodyCell>
                      <TableBodyCell>
                        <strong
                          style={{
                            color:
                              row.status === "overdue" ||
                              row.status === "failed"
                                ? "#dc6b6b"
                                : row.status === "pending"
                                  ? "#c56808"
                                  : row.isActive &&
                                      [
                                        "completed",
                                        "paid",
                                        "succeeded",
                                      ].includes(row.status)
                                    ? "#16803c"
                                    : "inherit",
                            fontWeight: 700,
                          }}
                        >
                          {row.isActive &&
                          ["completed", "paid", "succeeded"].includes(
                            row.status,
                          )
                            ? "Active"
                            : row.status === "overdue"
                              ? "Overdue"
                              : row.status === "pending"
                                ? "Pending"
                                : row.status === "failed"
                                  ? "Failed"
                                  : row.status === "cancelled"
                                    ? "Stopped"
                                    : row.status}
                        </strong>
                      </TableBodyCell>
                    </tr>
                  ) : (
                    <tr key={row.id}>
                      <TableBodyCell>
                        {row.createdAt
                          ? new Date(row.createdAt).toLocaleString()
                          : "—"}
                      </TableBodyCell>
                      <TableBodyCell>{row.email || "—"}</TableBodyCell>
                      <TableBodyCell>{row.companyName || "—"}</TableBodyCell>
                      <TableBodyCell>{row.description || "—"}</TableBodyCell>
                      <TableBodyCell>
                        {row.itemType || "Subscription"}
                      </TableBodyCell>
                      <TableBodyCell>
                        {row.reference ||
                          (kind === "subscription" ? "—" : row.id)}
                      </TableBodyCell>
                      <TableBodyCell>
                        {row.amount} {row.currency}
                      </TableBodyCell>
                      <TableBodyCell>{row.method || "—"}</TableBodyCell>
                      <TableBodyCell>
                        <strong
                          style={{
                            color:
                              row.status === "failed"
                                ? "#dc6b6b"
                                : row.status === "pending"
                                  ? "#c56808"
                                  : ["completed", "paid", "succeeded"].includes(
                                        row.status,
                                      )
                                    ? "#16803c"
                                    : "inherit",
                            fontWeight: 700,
                          }}
                        >
                          {["completed", "paid", "succeeded"].includes(
                            row.status,
                          )
                            ? "Complete"
                            : row.status === "pending"
                              ? "Pending"
                              : row.status === "failed"
                                ? "Failed"
                                : row.status === "cancelled"
                                  ? "Cancelled"
                                  : row.status}
                        </strong>
                      </TableBodyCell>
                      {kind === "subscription" && (
                        <TableBodyCell
                          title={
                            row.emailSentAt
                              ? new Date(row.emailSentAt).toLocaleString()
                              : undefined
                          }
                        >
                          {row.emailStatus === "sent"
                            ? "Sent"
                            : row.emailStatus === "failed"
                              ? "Failed"
                              : row.emailStatus === "pending"
                                ? "Pending"
                                : row.emailStatus === "unavailable"
                                  ? "No email address"
                                  : "—"}
                        </TableBodyCell>
                      )}
                    </tr>
                  ),
                )}
              </tbody>
            </RequestsTable>
          </TableScrollWrapper>
        )}
      </AllCreatorsPanel>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <button
          disabled={page === 1 || query.isFetching}
          onClick={() => setPage((value) => value - 1)}
        >
          Previous
        </button>
        <span>Page {page}</span>
        <button
          disabled={!query.data?.hasMore || query.isFetching}
          onClick={() => setPage((value) => value + 1)}
        >
          Next
        </button>
      </div>
    </AllCreatorsLayout>
  );
}
