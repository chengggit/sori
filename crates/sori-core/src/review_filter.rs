//! Saved filter trees for user-created review decks.

use serde::{Deserialize, Serialize};

use crate::vocabulary::{ReviewState, VocabularyEntry};

pub const MAX_FILTER_DEPTH: usize = 8;
pub const MAX_FILTER_CONDITIONS: usize = 64;
const MAX_FILTER_VALUE_CHARS: usize = 500;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FilterMatch {
    All,
    Any,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FilterField {
    Word,
    Type,
    Tag,
    Source,
    Definition,
    Example,
    Status,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum FilterOperator {
    Is,
    IsNot,
    Contains,
    DoesNotContain,
    StartsWith,
    EndsWith,
    Has,
    DoesNotHave,
    IsEmpty,
    IsNotEmpty,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum FilterNode {
    Group(FilterGroup),
    Condition(FilterCondition),
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FilterGroup {
    #[serde(rename = "match")]
    pub match_mode: FilterMatch,
    pub conditions: Vec<FilterNode>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FilterCondition {
    pub field: FilterField,
    pub operator: FilterOperator,
    #[serde(default)]
    pub value: Option<String>,
}

impl FilterGroup {
    pub fn condition_count(&self) -> usize {
        self.conditions
            .iter()
            .map(|condition| match condition {
                FilterNode::Group(group) => group.condition_count(),
                FilterNode::Condition(_) => 1,
            })
            .sum()
    }
}

pub fn validate_filter(filter: &FilterGroup) -> Result<(), String> {
    if filter.conditions.is_empty() {
        return Err("Add at least one filter condition.".into());
    }
    if filter.condition_count() > MAX_FILTER_CONDITIONS {
        return Err(format!(
            "Keep deck filters to at most {MAX_FILTER_CONDITIONS} conditions."
        ));
    }
    validate_group(filter, 0)
}

fn validate_group(group: &FilterGroup, depth: usize) -> Result<(), String> {
    if depth > MAX_FILTER_DEPTH {
        return Err(format!(
            "Keep nested filter groups to at most {MAX_FILTER_DEPTH} levels."
        ));
    }
    for node in &group.conditions {
        match node {
            FilterNode::Group(child) => {
                if child.conditions.is_empty() {
                    return Err("Add at least one condition to every filter group.".into());
                }
                validate_group(child, depth + 1)?;
            }
            FilterNode::Condition(condition) => validate_condition(condition)?,
        }
    }
    Ok(())
}

fn validate_condition(condition: &FilterCondition) -> Result<(), String> {
    if !operator_allowed(condition.field, condition.operator) {
        return Err("Choose a supported operator for this filter.".into());
    }
    let value = condition.value.as_deref().map(str::trim).unwrap_or("");
    if !matches!(
        condition.operator,
        FilterOperator::IsEmpty | FilterOperator::IsNotEmpty
    ) {
        if value.is_empty() {
            return Err("Enter a value for each filter condition.".into());
        }
        if value.chars().count() > MAX_FILTER_VALUE_CHARS {
            return Err(format!(
                "Filter values must be {MAX_FILTER_VALUE_CHARS} characters or fewer."
            ));
        }
    }
    if condition.field == FilterField::Status
        && !matches!(
            normalize(value).as_str(),
            "new" | "learning" | "due" | "scheduled"
        )
    {
        return Err("Choose New, Learning, Due, or Scheduled for SRS status.".into());
    }
    Ok(())
}

fn operator_allowed(field: FilterField, operator: FilterOperator) -> bool {
    use FilterField::{Definition, Example, Source, Status, Tag, Type, Word};
    use FilterOperator::{
        Contains, DoesNotContain, DoesNotHave, EndsWith, Has, Is, IsEmpty, IsNot, IsNotEmpty,
        StartsWith,
    };
    match field {
        Word => matches!(
            operator,
            Is | IsNot | Contains | DoesNotContain | StartsWith | EndsWith
        ),
        Type | Status => matches!(operator, Is | IsNot),
        Tag => matches!(operator, Has | DoesNotHave),
        Source => matches!(
            operator,
            Is | IsNot | Contains | DoesNotContain | IsEmpty | IsNotEmpty
        ),
        Definition | Example => {
            matches!(operator, Contains | DoesNotContain | IsEmpty | IsNotEmpty)
        }
    }
}

pub fn matches_filter(
    filter: &FilterGroup,
    entry: &VocabularyEntry,
    state: Option<&ReviewState>,
    now: i64,
) -> bool {
    matches_group(filter, entry, state, now)
}

fn matches_group(
    group: &FilterGroup,
    entry: &VocabularyEntry,
    state: Option<&ReviewState>,
    now: i64,
) -> bool {
    match group.match_mode {
        FilterMatch::All => group
            .conditions
            .iter()
            .all(|node| matches_node(node, entry, state, now)),
        FilterMatch::Any => group
            .conditions
            .iter()
            .any(|node| matches_node(node, entry, state, now)),
    }
}

fn matches_node(
    node: &FilterNode,
    entry: &VocabularyEntry,
    state: Option<&ReviewState>,
    now: i64,
) -> bool {
    match node {
        FilterNode::Group(group) => matches_group(group, entry, state, now),
        FilterNode::Condition(condition) => matches_condition(condition, entry, state, now),
    }
}

fn matches_condition(
    condition: &FilterCondition,
    entry: &VocabularyEntry,
    state: Option<&ReviewState>,
    now: i64,
) -> bool {
    let needle = normalize(condition.value.as_deref().unwrap_or(""));
    match condition.field {
        FilterField::Word => {
            let mut candidates = vec![normalize(&entry.word)];
            if let Some(form) = &entry.normalized_form {
                candidates.push(normalize(form));
            }
            text_matches(&candidates, condition.operator, &needle)
        }
        FilterField::Type => {
            let candidate = normalize(&part_of_speech(entry));
            text_matches(&[candidate], condition.operator, &needle)
        }
        FilterField::Tag => {
            let tags: Vec<String> = entry.tags.iter().map(|tag| normalize(tag)).collect();
            text_matches(&tags, condition.operator, &needle)
        }
        FilterField::Source => text_matches(
            &[normalize(&entry.source_title)],
            condition.operator,
            &needle,
        ),
        FilterField::Definition => {
            let text = entry
                .definition
                .as_ref()
                .map(|definition| normalize(&definition.text))
                .unwrap_or_default();
            text_matches(&[text], condition.operator, &needle)
        }
        FilterField::Example => {
            text_matches(&[normalize(&entry.context)], condition.operator, &needle)
        }
        FilterField::Status => {
            let candidate = normalize(review_status(state, now));
            text_matches(&[candidate], condition.operator, &needle)
        }
    }
}

fn text_matches(candidates: &[String], operator: FilterOperator, needle: &str) -> bool {
    match operator {
        FilterOperator::Is | FilterOperator::Has => candidates.iter().any(|value| value == needle),
        FilterOperator::IsNot | FilterOperator::DoesNotHave => {
            candidates.iter().all(|value| value != needle)
        }
        FilterOperator::Contains => candidates.iter().any(|value| value.contains(needle)),
        FilterOperator::DoesNotContain => candidates.iter().all(|value| !value.contains(needle)),
        FilterOperator::StartsWith => candidates.iter().any(|value| value.starts_with(needle)),
        FilterOperator::EndsWith => candidates.iter().any(|value| value.ends_with(needle)),
        FilterOperator::IsEmpty => candidates.iter().all(String::is_empty),
        FilterOperator::IsNotEmpty => candidates.iter().any(|value| !value.is_empty()),
    }
}

pub fn review_status(state: Option<&ReviewState>, now: i64) -> &'static str {
    match state {
        None => "new",
        Some(state) if state.due_at.is_some_and(|due| due <= now) => "due",
        Some(state) if state.repetitions == 0 => "learning",
        Some(_) => "scheduled",
    }
}

fn part_of_speech(entry: &VocabularyEntry) -> String {
    let declared = entry
        .definition
        .as_ref()
        .map(|definition| definition.part_of_speech.trim().to_lowercase())
        .unwrap_or_default();
    if !declared.is_empty() && declared != "unknown" {
        return declared;
    }
    const CLASSES: [&str; 10] = [
        "noun",
        "verb",
        "adjective",
        "adverb",
        "pronoun",
        "determiner",
        "particle",
        "conjunction",
        "interjection",
        "numeral",
    ];
    entry
        .tags
        .iter()
        .map(|tag| {
            let lower = tag.trim().to_lowercase();
            lower.strip_suffix('s').unwrap_or(&lower).to_string()
        })
        .find(|tag| CLASSES.contains(&tag.as_str()))
        .unwrap_or_default()
}

fn normalize(value: &str) -> String {
    compose_hangul(value.trim()).to_lowercase()
}

/// Compose modern conjoining Hangul jamo into syllables (NFC Hangul).
pub(crate) fn compose_hangul(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    let mut output = String::with_capacity(value.len());
    let mut index = 0;
    while index < chars.len() {
        let lead = chars[index] as u32;
        if (0x1100..=0x1112).contains(&lead) {
            if let Some(vowel_char) = chars.get(index + 1) {
                let vowel = *vowel_char as u32;
                if (0x1161..=0x1175).contains(&vowel) {
                    let mut code = 0xAC00 + ((lead - 0x1100) * 21 + (vowel - 0x1161)) * 28;
                    let mut consumed = 2;
                    if let Some(tail_char) = chars.get(index + 2) {
                        let tail = *tail_char as u32;
                        if (0x11A8..=0x11C2).contains(&tail) {
                            code += tail - 0x11A7;
                            consumed = 3;
                        }
                    }
                    if let Some(syllable) = char::from_u32(code) {
                        output.push(syllable);
                        index += consumed;
                        continue;
                    }
                }
            }
        }
        output.push(chars[index]);
        index += 1;
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dictionary::Definition;

    fn entry(
        word: &str,
        normalized_form: Option<&str>,
        source_title: &str,
        context: &str,
        part_of_speech: Option<&str>,
        meaning: Option<&str>,
        tags: &[&str],
    ) -> VocabularyEntry {
        VocabularyEntry {
            id: 1,
            word: word.into(),
            normalized_form: normalized_form.map(str::to_string),
            document_id: None,
            source_title: source_title.into(),
            context: context.into(),
            created_at: 100,
            definition: meaning.map(|meaning| Definition {
                term: word.into(),
                part_of_speech: part_of_speech.unwrap_or("").into(),
                text: meaning.into(),
                source_url: String::new(),
                hanja: None,
                custom: true,
                note: None,
            }),
            tags: tags.iter().map(|tag| tag.to_string()).collect(),
        }
    }

    fn condition(field: FilterField, operator: FilterOperator, value: Option<&str>) -> FilterNode {
        FilterNode::Condition(FilterCondition {
            field,
            operator,
            value: value.map(str::to_string),
        })
    }

    fn group(match_mode: FilterMatch, conditions: Vec<FilterNode>) -> FilterGroup {
        FilterGroup {
            match_mode,
            conditions,
        }
    }

    #[test]
    fn matches_normalized_text_case_and_field_operators() {
        let decomposed = "\u{1112}\u{1161}\u{11ab}\u{1100}\u{1173}\u{11af}";
        let word = entry(
            decomposed,
            Some("한글"),
            "10CM - 볼눈",
            "",
            Some("Noun"),
            Some("Hello"),
            &["Reading", "Topik"],
        );
        let now = 1_000;
        let matches = |condition: FilterNode| {
            matches_filter(&group(FilterMatch::All, vec![condition]), &word, None, now)
        };
        assert!(matches(condition(
            FilterField::Word,
            FilterOperator::Is,
            Some("한글")
        )));
        assert!(matches(condition(
            FilterField::Word,
            FilterOperator::Contains,
            Some("한글")
        )));
        assert!(matches(condition(
            FilterField::Source,
            FilterOperator::Contains,
            Some("10cm")
        )));
        assert!(matches(condition(
            FilterField::Source,
            FilterOperator::Contains,
            Some("볼눈")
        )));
        assert!(matches(condition(
            FilterField::Source,
            FilterOperator::IsNotEmpty,
            None
        )));
        assert!(matches(condition(
            FilterField::Definition,
            FilterOperator::Contains,
            Some("hello")
        )));
        assert!(matches(condition(
            FilterField::Definition,
            FilterOperator::DoesNotContain,
            Some("bye")
        )));
        assert!(matches(condition(
            FilterField::Example,
            FilterOperator::IsEmpty,
            None
        )));
        assert!(matches(condition(
            FilterField::Tag,
            FilterOperator::Has,
            Some("reading")
        )));
        assert!(matches(condition(
            FilterField::Tag,
            FilterOperator::DoesNotHave,
            Some("verbs")
        )));
        assert!(matches(condition(
            FilterField::Type,
            FilterOperator::Is,
            Some("noun")
        )));
        assert!(matches(condition(
            FilterField::Type,
            FilterOperator::IsNot,
            Some("verb")
        )));
        assert!(!matches(condition(
            FilterField::Word,
            FilterOperator::StartsWith,
            Some("글")
        )));
        assert!(!matches(condition(
            FilterField::Tag,
            FilterOperator::Has,
            Some("missing")
        )));

        let empty = entry("", None, "", "", None, None, &[]);
        assert!(matches_filter(
            &group(
                FilterMatch::All,
                vec![
                    condition(FilterField::Source, FilterOperator::IsEmpty, None),
                    condition(FilterField::Definition, FilterOperator::IsEmpty, None),
                    condition(FilterField::Tag, FilterOperator::DoesNotHave, Some("tag")),
                    condition(FilterField::Type, FilterOperator::Is, Some("")),
                ],
            ),
            &empty,
            None,
            now
        ));
    }

    #[test]
    fn evaluates_nested_groups_and_review_statuses() {
        let word = entry(
            "학교",
            None,
            "한국 생활",
            "학교에 가요.",
            Some("noun"),
            Some("school"),
            &["reading", "nouns"],
        );
        let now = 1_000;
        let nested = group(
            FilterMatch::All,
            vec![
                condition(FilterField::Type, FilterOperator::Is, Some("noun")),
                FilterNode::Group(group(
                    FilterMatch::Any,
                    vec![
                        condition(FilterField::Tag, FilterOperator::Has, Some("verbs")),
                        condition(FilterField::Tag, FilterOperator::Has, Some("nouns")),
                    ],
                )),
            ],
        );
        assert!(matches_filter(&nested, &word, None, now));
        let false_all = group(
            FilterMatch::All,
            vec![
                condition(FilterField::Tag, FilterOperator::Has, Some("nouns")),
                condition(FilterField::Tag, FilterOperator::Has, Some("verbs")),
            ],
        );
        assert!(!matches_filter(&false_all, &word, None, now));
        let any = group(
            FilterMatch::Any,
            vec![
                condition(FilterField::Tag, FilterOperator::Has, Some("verbs")),
                condition(FilterField::Source, FilterOperator::Contains, Some("한국")),
            ],
        );
        assert!(matches_filter(&any, &word, None, now));

        let status_matches = |value: &str, state: Option<&ReviewState>, at: i64| {
            matches_filter(
                &group(
                    FilterMatch::All,
                    vec![condition(
                        FilterField::Status,
                        FilterOperator::Is,
                        Some(value),
                    )],
                ),
                &word,
                state,
                at,
            )
        };
        assert!(status_matches("new", None, now));
        let learning = ReviewState {
            vocabulary_id: 1,
            ease: 2.5,
            interval_seconds: 600,
            repetitions: 0,
            lapses: 1,
            due_at: Some(now + 600),
            last_reviewed_at: Some(now),
            review_count: 1,
            introduced_at: Some(now),
        };
        assert!(status_matches("learning", Some(&learning), now));
        assert!(status_matches("due", Some(&learning), now + 600));
        let scheduled = ReviewState {
            vocabulary_id: 1,
            ease: 2.5,
            interval_seconds: 86_400,
            repetitions: 2,
            lapses: 0,
            due_at: Some(now + 86_400),
            last_reviewed_at: Some(now),
            review_count: 2,
            introduced_at: Some(now - 86_400),
        };
        assert!(status_matches("scheduled", Some(&scheduled), now));
        assert!(!status_matches("due", Some(&scheduled), now));
        assert_eq!(review_status(None, now), "new");
        assert_eq!(review_status(Some(&learning), now), "learning");
        assert_eq!(review_status(Some(&learning), now + 600), "due");
        assert_eq!(review_status(Some(&scheduled), now), "scheduled");
    }

    #[test]
    fn validates_filter_trees() {
        let valid = group(
            FilterMatch::All,
            vec![
                condition(FilterField::Type, FilterOperator::Is, Some("noun")),
                FilterNode::Group(group(
                    FilterMatch::Any,
                    vec![
                        condition(FilterField::Example, FilterOperator::IsEmpty, None),
                        condition(FilterField::Source, FilterOperator::Contains, Some("10CM")),
                    ],
                )),
            ],
        );
        assert!(validate_filter(&valid).is_ok());
        let json = serde_json::to_string(&valid).unwrap();
        assert_eq!(serde_json::from_str::<FilterGroup>(&json).unwrap(), valid);
        assert!(validate_filter(&group(FilterMatch::All, vec![])).is_err());
        assert!(validate_filter(&group(
            FilterMatch::All,
            vec![condition(
                FilterField::Type,
                FilterOperator::Contains,
                Some("noun")
            )]
        ))
        .is_err());
        assert!(validate_filter(&group(
            FilterMatch::All,
            vec![condition(
                FilterField::Word,
                FilterOperator::Contains,
                Some(" ")
            )]
        ))
        .is_err());
        assert!(validate_filter(&group(
            FilterMatch::All,
            vec![condition(
                FilterField::Status,
                FilterOperator::Is,
                Some("paused")
            )]
        ))
        .is_err());
        assert!(validate_filter(&group(
            FilterMatch::All,
            vec![FilterNode::Group(group(FilterMatch::Any, vec![]))]
        ))
        .is_err());
        assert!(validate_filter(&group(
            FilterMatch::All,
            (0..65)
                .map(|_| condition(FilterField::Type, FilterOperator::Is, Some("noun")))
                .collect()
        ))
        .is_err());
        let mut deep = condition(FilterField::Type, FilterOperator::Is, Some("noun"));
        for _ in 0..10 {
            deep = FilterNode::Group(group(FilterMatch::All, vec![deep]));
        }
        assert!(validate_filter(&group(FilterMatch::All, vec![deep])).is_err());
    }
}
