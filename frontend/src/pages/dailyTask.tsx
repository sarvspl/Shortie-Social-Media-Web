import React, { useEffect, useState } from "react";
import RootLayout from "@/component/layout/Layout";
import { apiInstanceFetch } from "@/util/ApiInstance";
import { setToast } from "@/util/toast";

interface DailyTaskItem {
  _id: string;
  section: "task" | "inaam";
  title: string;
  subtitle: string;
  points: number;
  targetCount: number;
  icon: string;
  buttonText: string;
  noticeText: string;
  isActive: boolean;
}

const DailyTaskPage = () => {
  const [items, setItems] = useState<DailyTaskItem[]>([]);
  const [activeTab, setActiveTab] = useState<"task" | "inaam">("task");
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [section, setSection] = useState<"task" | "inaam">("task");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [points, setPoints] = useState("100");
  const [targetCount, setTargetCount] = useState("3");
  const [buttonText, setButtonText] = useState("Play");
  const [noticeText, setNoticeText] = useState("");

  const fetchItems = async () => {
    setLoading(true);
    try {
      const res: any = await apiInstanceFetch.get("admin/dailyTask/list");
      if (res?.status) {
        setItems(res.data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const resetForm = (targetSection: "task" | "inaam" = activeTab) => {
    setEditingId(null);
    setSection(targetSection);
    setTitle("");
    setSubtitle("");
    setPoints(targetSection === "inaam" ? "500" : "100");
    setTargetCount("3");
    setButtonText(targetSection === "inaam" ? "Exchange" : "Play");
    setNoticeText("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !noticeText.trim()) {
      setToast("error", "Please enter a title");
      return;
    }

    const payload = {
      section,
      title: title.trim(),
      subtitle: subtitle.trim(),
      points: Number(points || 0),
      targetCount: Number(targetCount || 1),
      buttonText: buttonText.trim() || (section === "inaam" ? "Exchange" : "Play"),
      noticeText: noticeText.trim(),
    };

    try {
      const res: any = editingId
        ? await apiInstanceFetch.patch(`admin/dailyTask/update?id=${editingId}`, payload)
        : await apiInstanceFetch.post("admin/dailyTask/create", payload);
      if (res?.status) {
        setToast("success", editingId ? "Updated successfully" : "Added successfully");
        resetForm(section);
        fetchItems();
      } else {
        setToast("error", res?.message || "Failed to save");
      }
    } catch (err) {
      setToast("error", "Failed to save item");
    }
  };

  const handleEdit = (item: DailyTaskItem) => {
    setEditingId(item._id);
    setSection(item.section);
    setTitle(item.title || "");
    setSubtitle(item.subtitle || "");
    setPoints(String(item.points ?? 0));
    setTargetCount(String(item.targetCount ?? 1));
    setButtonText(item.buttonText || (item.section === "inaam" ? "Exchange" : "Play"));
    setNoticeText(item.noticeText || "");
  };

  const handleToggle = async (id: string) => {
    const res: any = await apiInstanceFetch.patch(`admin/dailyTask/toggle?id=${id}`, {});
    if (res?.status) fetchItems();
  };

  const handleDelete = async (id: string) => {
    const res: any = await apiInstanceFetch.delete(`admin/dailyTask/delete?id=${id}`, {});
    if (res?.status) {
      setToast("success", "Deleted");
      fetchItems();
    }
  };

  const filtered = items.filter((i) => i.section === activeTab);

  return (
    <div className="userPage p-3">
      <div className="card p-4 shadow-sm border-0">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div>
            <h4 className="mb-1">Task & Inaam Ghar Management</h4>
            <small className="text-muted">Configure Daily Tasks and Inaam Ghar rewards shown in live streaming</small>
          </div>
          <div className="d-flex gap-2">
            <button
              type="button"
              className={`btn btn-sm ${activeTab === "task" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => {
                setActiveTab("task");
                if (!editingId) resetForm("task");
              }}
            >
              Task ({items.filter((i) => i.section === "task").length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeTab === "inaam" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => {
                setActiveTab("inaam");
                if (!editingId) resetForm("inaam");
              }}
            >
              Inaam Ghar ({items.filter((i) => i.section === "inaam").length})
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="row g-3 mb-4 p-3 rounded" style={{ background: "#f8f9fc" }}>
          <div className="col-md-3">
            <label className="form-label">Section</label>
            <select
              className="form-select"
              value={section}
              onChange={(e) => {
                const next = e.target.value === "inaam" ? "inaam" : "task";
                setSection(next);
                setButtonText(next === "inaam" ? "Exchange" : "Play");
              }}
            >
              <option value="task">Task</option>
              <option value="inaam">Inaam Ghar</option>
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label">Title</label>
            <input
              type="text"
              className="form-control"
              placeholder={section === "inaam" ? "e.g. Porsche 911" : "e.g. Teen Patti"}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="col-md-2">
            <label className="form-label">Subtitle / Duration</label>
            <input
              type="text"
              className="form-control"
              placeholder={section === "inaam" ? "e.g. (3 days)" : "e.g. Daily"}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
            />
          </div>
          <div className="col-md-2">
            <label className="form-label">{section === "inaam" ? "Cost Points" : "Reward Points"}</label>
            <input
              type="number"
              className="form-control"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </div>
          <div className="col-md-2">
            <label className="form-label">{section === "inaam" ? "Button Label" : "Target Count"}</label>
            {section === "inaam" ? (
              <input
                type="text"
                className="form-control"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
              />
            ) : (
              <input
                type="number"
                className="form-control"
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
              />
            )}
          </div>
          {section === "inaam" && (
            <div className="col-md-9">
              <label className="form-label">Notice Banner (Optional)</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. *Please complete your exchange before expiry."
                value={noticeText}
                onChange={(e) => setNoticeText(e.target.value)}
              />
            </div>
          )}
          <div className="col-md-3 d-flex align-items-end gap-2">
            <button type="submit" className="btn btn-primary w-100">
              {editingId ? "Update" : "Add Item"}
            </button>
            {editingId && (
              <button type="button" className="btn btn-outline-secondary" onClick={() => resetForm()}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="table-responsive">
          <table className="table align-middle">
            <thead>
              <tr>
                <th>Title</th>
                <th>Subtitle</th>
                <th>{activeTab === "inaam" ? "Points Cost" : "Reward / Target"}</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="text-center">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-muted">No items added for {activeTab === "task" ? "Task" : "Inaam Ghar"} yet.</td></tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item._id}>
                    <td className="fw-semibold">{item.title}</td>
                    <td>{item.subtitle || "-"}</td>
                    <td>
                      {item.points} {activeTab === "inaam" ? "Points" : `Coins (0/${item.targetCount})`}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${item.isActive ? "btn-success" : "btn-secondary"}`}
                        onClick={() => handleToggle(item._id)}
                      >
                        {item.isActive ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td className="d-flex gap-2">
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => handleEdit(item)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => handleDelete(item._id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

(DailyTaskPage as any).getLayout = function getLayout(page: React.ReactNode) {
  return <RootLayout>{page}</RootLayout>;
};

export default DailyTaskPage;
