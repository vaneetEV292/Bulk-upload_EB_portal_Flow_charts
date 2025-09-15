
/// solution
export const uploadExcelSkip = async (
  req: MyUserRequest,
  res: express.Response,
  dataArray: any[],
  layout: any[],
  modal: string
) => {
  try {
    let errorData: any[] = [];
    let successData: any[] = [];
    let stagedData: any[] = [];

    const createdBy =
      req.user.parentsId === null
        ? { createdBy: req.user.companyCode }
        : { createdBy: req.user.parentsId };

    // ✅ Parse unique/required fields once
    const uniqueFields = JSON.parse(req.body.uniqueField.slice(1, -1));
    const requiredFields = JSON.parse(req.body.requiredField.slice(1, -1));
    const dateFormat = req.body.dateFormat;

    // ✅ Step 1: Employee-specific CSV cleaning
    if (modal === "Employee") {
      const dedup = removeDuplicateRelationInCsv(dataArray);
      dataArray = dedup.filteredData;
      errorData.push(
        ...dedup.removedData.map((r) => ({
          errorMessage: `Duplicate relation or Invalid relation.`,
          ...r,
        }))
      );

      const childCheck = await checkChildCount(dataArray);
      dataArray = childCheck.filteredData;
      errorData.push(
        ...childCheck.removedData.map((r) => ({
          errorMessage: `Relation ${r["Relationship With Employee"]} exceeds the limit.`,
          ...r,
        }))
      );
    }

    // ✅ Step 2: Remove duplicates in batch
    const uniqueData = removeDuplicatesByFields(dataArray, uniqueFields);
    dataArray = uniqueData.filteredData;
    errorData.push(...uniqueData.removedData);

    // ✅ Step 3: Collect all lookup keys
    const keyField =
      modal === "Contacts"
        ? "Mobile"
        : modal === "Clients"
        ? "Organization Email"
        : "Official Email";

    const allKeys = dataArray.map((d) => d[keyField]).filter(Boolean);
    const empIds = dataArray
      .map((d) => d["Primary Employee"]?.slice(5))
      .filter(Boolean);
    const policyIds = dataArray.map((d) => d["policyId"]).filter(Boolean);
    const orgIds =
      modal === "Contacts"
        ? dataArray
            .map((d) => d["organisation Id"]?.split("EV00")[1])
            .filter(Boolean)
        : [];

    // ✅ Step 4: Bulk DB fetch
    const [existingData, employees, policies, families, clients] =
      await Promise.all([
        getKeyValuesFromDb(keyField, modal, allKeys), // must return array
        Employee.find({ employeeId: { $in: empIds.map((id) => parseInt(id)) } }),
        Policy.find({ "policyCase.policyNumber": { $in: policyIds } }),
        FamilyDetails.find({ employeeId: { $in: empIds } }),
        modal === "Contacts"
          ? Client.find({ clientId: { $in: orgIds } })
          : [],
      ]);

    // ✅ Step 5: Build lookup maps
    const existingMap = new Map(existingData.map((doc) => [doc[keyField], doc]));
    const empMap = new Map(employees.map((e) => [e.employeeId.toString(), e]));
    const policyMap = new Map(
      policies.map((p) => [p.policyCase.policyNumber, p])
    );
    const familyMap = new Map(families.map((f) => [f.employeeId.toString(), f]));
    const clientMap = new Map(clients.map((c) => [c.clientId, c]));

    // ✅ Step 6: Validate each record
    const emps: Record<string, any[]> = {}; // for in-batch dependent duplicate tracking

    for (const record of dataArray) {
      try {
        // Contacts → enrich organisation
        if (modal === "Contacts") {
          const orgId = record["organisation Id"]?.split("EV00")[1];
          const clientDetail = clientMap.get(orgId);
          if (clientDetail) {
            const [orgName] = await getKeysValue(
              clientDetail._id,
              "Organization",
              "Clients"
            );
            record["organisation Id"] = clientDetail._id.toString();
            record["organisation label"] = orgName?.value;
            record["organisation Name"] = "";
          } else {
            record["organisation label"] = "None of these";
            record["organisation Id"] = "None of these";
          }
        }

        // Clients → set static location
        if (modal === "Clients") {
          record["Location Name"] = "Registered Address";
          record["Location Type"] = "Registered Address";
        }

        // Required fields
        const missing = requiredFields.find((f) => !record[f]);
        if (missing) {
          errorData.push({
            errorMessage: `Required field missing: ${missing}`,
            ...record,
          });
          continue;
        }

        // Validate format
        const valid = validateData(record, requiredFields);
        if (valid !== true) {
          errorData.push({
            errorMessage: `Invalid data for keys: ${valid}`,
            ...record,
          });
          continue;
        }

        // Apply date formatting
        record = await formatDate(record, dateFormat);

        // DB duplicate
        if (existingMap.has(record[keyField])) {
          errorData.push({
            errorMessage: `Duplicate ${keyField}: ${record[keyField]}`,
            ...record,
          });
          continue;
        }

        // Contacts validation
        if (modal === "Contacts") {
          const isValid = validateContactBulkUploadFields(record);
          if (isValid !== true) {
            errorData.push({
              errorMessage: `Invalid contact fields: ${isValid}`,
              ...record,
            });
            continue;
          }
        }

        // Clients validation
        if (modal === "Clients") {
          const isValid = validateClientBulkUploadFields(record);
          if (isValid !== true) {
            errorData.push({
              errorMessage: `Invalid client fields: ${isValid}`,
              ...record,
            });
            continue;
          }
        }

        // Employees & dependents
        if (modal === "Employee") {
          // DOB check
          if (typeof record["Date Of Birth"] === "string") {
            errorData.push({
              errorMessage: "Invalid Date of Birth",
              ...record,
            });
            continue;
          }

          if (record["Member Type"]?.toLowerCase() === "dependent") {
            const empId = record["Primary Employee"]?.slice(5);
            const emp = empMap.get(empId);
            if (!emp) {
              errorData.push({
                errorMessage: `Primary employee ${empId} not found`,
                ...record,
              });
              continue;
            }

            const family = familyMap.get(emp._id.toString());
            const policy = policyMap.get(record.policyId);

            const relation = record["Relationship With Employee"]?.toLowerCase();

            // Already exists in DB
            const existingRelations =
              family?.members.map((m: any) =>
                m.relationWithEmployee?.toLowerCase()
              ) || [];
            if (existingRelations.includes(relation)) {
              errorData.push({
                errorMessage: `Relationship ${relation} already exists`,
                ...record,
              });
              continue;
            }

            // Policy parent set rule
            if (
              policy?.planType?.setOfParents === "single" &&
              ["father", "mother", "father-in-law", "mother-in-law"].includes(
                relation
              )
            ) {
              if (
                existingRelations.some((r: string) =>
                  ["father", "mother", "father-in-law", "mother-in-law"].includes(
                    r
                  )
                )
              ) {
                errorData.push({
                  errorMessage: `Relationship ${relation} not allowed (setOfParents=single)`,
                  ...record,
                });
                continue;
              }
            }

            // Child count limit
            if (relation === "son" || relation === "daughter") {
              const maxChildren =
                policy?.planType?.basicConfig?.split("1C").length - 1;
              const childCount =
                family?.members.filter((m: any) =>
                  ["son", "daughter"].includes(
                    m.relationWithEmployee?.toLowerCase()
                  )
                ).length || 0;
              if (childCount >= maxChildren) {
                errorData.push({
                  errorMessage: `Child limit exceeded for ${relation}`,
                  ...record,
                });
                continue;
              }
            }

            // In-batch duplicate check
            if (emps[record["Primary Employee"]]) {
              const existingBatch = emps[record["Primary Employee"]];
              const duplicateInBatch = existingBatch.find(
                (e) =>
                  e["First Name"] === record["First Name"] &&
                  e["Last Name"] === record["Last Name"] &&
                  e["Relationship With Employee"] ===
                    record["Relationship With Employee"]
              );
              if (duplicateInBatch) {
                errorData.push({
                  errorMessage: `Duplicate dependent in same batch`,
                  ...record,
                });
                continue;
              }
              emps[record["Primary Employee"]] = [
                ...existingBatch,
                { ...record },
              ];
            } else {
              emps[record["Primary Employee"]] = [{ ...record }];
            }
          } else {
            // Employee validation
            const isValid = validateEmployeeBulkUploadFields(record);
            if (isValid !== true) {
              errorData.push({
                errorMessage: `Invalid employee fields: ${isValid}`,
                ...record,
              });
              continue;
            }
          }
        }

        // If passed all checks
        stagedData.push({ ...record, ...createdBy });
      } catch (err: any) {
        errorData.push({
          errorMessage: `Error validating record: ${err.message}`,
          ...record,
        });
      }
    }

    // ✅ Step 7: Bulk insert
    let result: any[] = [];
    if (stagedData.length > 0) {
      result = await dataSkipNew(req, res, stagedData, layout, modal);
    }

    successData = result;

    // ✅ Step 8: Final response
    return helper.generateSucc(res, GlobalMessage.DATA_SAVED, {
      successData: successData.length,
      skipCount: errorData.length,
      overWriteCount: 0,
      overWriteData: [],
      errorData,
    });
  } catch (error: any) {
    console.error(error);
    return res
      .status(500)
      .json({ message: GlobalMessage.SERVER_ERROR, error: error.message });
  }
};